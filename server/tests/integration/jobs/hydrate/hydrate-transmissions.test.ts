import { describe, expect, it } from "vitest";

import { transmissionDailyReportDb } from "@/common/model/collections";
import { computeDailyTransmissions } from "@/jobs/hydrate/transmissions/hydrate-transmissions";
import { useMongo } from "@tests/jest/setupMongo";

describe("computeDailyTransmissions", () => {
  useMongo();

  it("ne fait rien, sans échouer, un jour sans transmission traitée", async () => {
    await expect(computeDailyTransmissions()).resolves.toBeUndefined();
    expect(await transmissionDailyReportDb().countDocuments()).toBe(0);
  });
});
