// Kafka consumer: reads EVERY event from the `tickr.activity` topic and
// stores it as an activity-feed row.
//
// Consumer group "activity-service": Kafka remembers how far this group has
// read (its offset). If the service restarts it continues where it stopped;
// with 2 replicas the topic's partitions would be split between them.
import { Kafka, logLevel } from 'kafkajs';
import { config } from './config.js';
import { logger } from './lib/logger.js';
import { Activity } from './models/Activity.js';
import { describe } from './describe.js';

export const TOPIC = 'tickr.activity';
const GROUP_ID = 'activity-service';
const RETRY_MS = 5000;
let status = 'down';

export async function startConsumer() {
  if (!config.kafkaBrokers.length) {
    status = 'off';
    logger.warn('KAFKA_BROKERS not set - activity feed will stay empty');
    return;
  }
  const kafka = new Kafka({ clientId: config.serviceName, brokers: config.kafkaBrokers, logLevel: logLevel.WARN });
  const consumer = kafka.consumer({ groupId: GROUP_ID });
  consumer.on(consumer.events.CRASH, () => {
    status = 'down';
  });

  try {
    // Make sure the topic exists (3 partitions so work can be split later)
    const admin = kafka.admin();
    await admin.connect();
    await admin.createTopics({ topics: [{ topic: TOPIC, numPartitions: 3, replicationFactor: 1 }] });
    await admin.disconnect();

    await consumer.connect();
    // fromBeginning: a brand-new group first replays the whole history
    await consumer.subscribe({ topic: TOPIC, fromBeginning: true });
    await consumer.run({
      eachMessage: async ({ partition, message }) => {
        const event = JSON.parse(message.value.toString());
        try {
          await Activity.create({
            eventId: event.eventId,
            userId: String(event.data?.userId || 'system'),
            type: event.type,
            title: describe(event),
            occurredAt: event.occurredAt,
            kafka: { partition, offset: message.offset },
            data: event.data,
          });
          logger.info({ type: event.type, partition, offset: message.offset }, 'activity stored');
        } catch (err) {
          if (err.code === 11000) return; // duplicate delivery - already stored
          throw err; // Kafka will redeliver
        }
      },
    });
    status = 'up';
    logger.info({ topic: TOPIC, group: GROUP_ID }, 'Kafka consumer running');
  } catch (err) {
    status = 'down';
    logger.warn({ err: err.message }, `Kafka unavailable - retrying in ${RETRY_MS / 1000}s`);
    await consumer.disconnect().catch(() => {});
    setTimeout(startConsumer, RETRY_MS);
  }
}

export const kafkaStatus = () => status;
