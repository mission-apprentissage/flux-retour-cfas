import logger from "@/common/logger";
import { usersMigrationDb } from "@/common/model/collections";

export const up = async () => {
  const { modifiedCount } = await usersMigrationDb().updateMany(
    {
      $or: [
        { reminder_missing_data_sent_date: { $exists: true } },
        { reminder_missing_configuration_and_data_sent_date: { $exists: true } },
      ],
    },
    {
      $unset: {
        reminder_missing_data_sent_date: "",
        reminder_missing_configuration_and_data_sent_date: "",
      },
    }
  );

  logger.info({ comptes: modifiedCount }, "[Migration] Dates de relance email retirées des comptes");
};
