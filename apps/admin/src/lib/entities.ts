import { ACTIVE_ENTITIES } from '@wirky/shared';

/**
 * V1 runs in Morocco only (ACTIVE_ENTITIES): entity pickers and "For" columns stay hidden until a second
 * entity is active. The data model keeps every entity, so they come back without a migration.
 */
export const MULTI_ENTITY = ACTIVE_ENTITIES.length > 1;
export { ACTIVE_ENTITIES };
