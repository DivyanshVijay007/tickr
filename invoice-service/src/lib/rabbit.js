// RabbitMQ helper: one durable TOPIC exchange shared by all services.
//  - publish(type, data)              -> sends an event with routing key = type
//  - subscribe(queue, keys, handler)  -> durable queue bound to routing keys
// The connection retries every 5s, so a service still starts (and serves
// HTTP) when RabbitMQ is down, and reconnects automatically later.
import amqp from 'amqplib';
import { randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { logger } from './logger.js';
import { streamEvent } from './kafka.js';

export const EXCHANGE = 'freelance.events';
const RETRY_MS = 5000;

let connection = null;
let channel = null;
let connecting = false;
const subscriptions = [];

export async function connectRabbit() {
  if (!config.rabbitUrl) {
    logger.warn('RABBITMQ_URL not set - events are disabled');
    return;
  }
  if (connecting || channel) return;
  connecting = true;
  try {
    connection = await amqp.connect(config.rabbitUrl);
    connection.on('error', (err) => logger.error({ err: err.message }, 'RabbitMQ connection error'));
    connection.on('close', () => {
      logger.warn(`RabbitMQ connection closed - reconnecting in ${RETRY_MS / 1000}s`);
      channel = null;
      connection = null;
      setTimeout(connectRabbit, RETRY_MS);
    });

    const ch = await connection.createChannel();
    await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
    await ch.prefetch(10);
    channel = ch;
    logger.info('RabbitMQ connected');

    for (const sub of subscriptions) await setupConsumer(sub);
  } catch (err) {
    logger.warn({ err: err.message }, `RabbitMQ unavailable - retrying in ${RETRY_MS / 1000}s`);
    channel = null;
    setTimeout(connectRabbit, RETRY_MS);
  } finally {
    connecting = false;
  }
}

/** Publish an event. Returns false (and logs) if RabbitMQ is not connected. */
export function publish(type, data) {
  const event = { eventId: randomUUID(), type, occurredAt: new Date().toISOString(), data };
  streamEvent(event); // also kept in the Kafka event log (no-op when Kafka is off)
  if (!channel) {
    // A production system would use the "transactional outbox" pattern here
    // so events are never lost while the broker is down (future work).
    logger.warn({ type }, 'RabbitMQ not connected - event NOT published');
    return false;
  }
  channel.publish(EXCHANGE, type, Buffer.from(JSON.stringify(event)), {
    persistent: true,
    contentType: 'application/json',
    messageId: event.eventId,
  });
  logger.info({ type, eventId: event.eventId }, 'event published');
  return true;
}

/** Register a consumer. It is (re)attached every time the connection comes up. */
export async function subscribe(queue, routingKeys, handler) {
  const sub = { queue, routingKeys, handler };
  subscriptions.push(sub);
  if (channel) await setupConsumer(sub);
}

async function setupConsumer({ queue, routingKeys, handler }) {
  const ch = channel;
  // A dead-letter queue would be configured here with the
  // `x-dead-letter-exchange` argument (listed as future work).
  await ch.assertQueue(queue, { durable: true });
  for (const key of routingKeys) await ch.bindQueue(queue, EXCHANGE, key);

  await ch.consume(queue, async (msg) => {
    if (!msg) return;
    const routingKey = msg.fields.routingKey;
    try {
      const event = JSON.parse(msg.content.toString());
      logger.info({ type: routingKey, eventId: event.eventId }, 'event received');
      await handler(event);
      ch.ack(msg); // only acknowledge after the work succeeded
    } catch (err) {
      logger.error({ err: err.message, type: routingKey }, 'event handler failed - message rejected');
      ch.nack(msg, false, false);
    }
  });
  logger.info({ queue, routingKeys }, 'consumer ready');
}

export const rabbitStatus = () => (channel ? 'up' : 'down');
