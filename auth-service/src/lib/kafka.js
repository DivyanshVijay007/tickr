// Kafka producer (optional) - streams every domain event to the
// `tickr.activity` topic so other systems can replay the full history.
//
// Why both RabbitMQ AND Kafka?
//  - RabbitMQ = work queue: each event triggers a job once (send an email,
//    lock time entries). Messages are removed after they are handled.
//  - Kafka    = event log: events are KEPT, in order, and any number of
//    consumers (activity feed, analytics, audit) can read them at their own
//    pace, even replaying from the beginning.
//
// KAFKA_BROKERS not set (e.g. on the free Render deploy) -> streaming is off.
// Kafka down -> events still go to RabbitMQ; we just log that the copy failed.
import { Kafka, logLevel } from 'kafkajs';
import { config } from '../config.js';
import { logger } from './logger.js';

export const ACTIVITY_TOPIC = 'tickr.activity';
const RETRY_MS = 5000;

let producer = null;
let connected = false;

export async function connectKafka() {
  if (!config.kafkaBrokers.length) {
    logger.info('KAFKA_BROKERS not set - event streaming to Kafka is disabled');
    return;
  }
  if (producer) return;
  const kafka = new Kafka({ clientId: config.serviceName, brokers: config.kafkaBrokers, logLevel: logLevel.WARN });
  producer = kafka.producer({ allowAutoTopicCreation: true });
  producer.on(producer.events.DISCONNECT, () => {
    connected = false;
  });

  const attempt = async () => {
    try {
      await producer.connect();
      connected = true;
      logger.info({ brokers: config.kafkaBrokers }, 'Kafka producer connected');
    } catch (err) {
      logger.warn({ err: err.message }, `Kafka unavailable - retrying in ${RETRY_MS / 1000}s`);
      setTimeout(attempt, RETRY_MS);
    }
  };
  attempt();
}

/** Copy an event (same shape as the RabbitMQ one) to the Kafka log. Never throws. */
export function streamEvent(event) {
  if (!connected) return;
  producer
    .send({
      topic: ACTIVITY_TOPIC,
      // Same key -> same partition -> one user's events stay in order
      messages: [{ key: String(event.data?.userId || 'system'), value: JSON.stringify(event), headers: { type: event.type } }],
    })
    .catch((err) => logger.warn({ err: err.message, type: event.type }, 'Kafka send failed'));
}

export const kafkaStatus = () => (!config.kafkaBrokers.length ? 'off' : connected ? 'up' : 'down');
