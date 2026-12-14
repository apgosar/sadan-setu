-- "Owner's family" is no longer a separate occupancy: a flat where the owner's family lives is owner occupied
UPDATE "units" SET "occupancy" = 'OWNER_OCCUPIED' WHERE "occupancy" = 'OWNER_FAMILY';
