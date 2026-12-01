export const up = async () => {
  if (process.env.MNA_TDB_ENV === "production") {
    return;
  }
  const { seedSipaVnext } = await import("@/jobs/sipa/seed-sipa-vnext");
  await seedSipaVnext({});
};

export const down = async () => {
  const { seedSipaVnext } = await import("@/jobs/sipa/seed-sipa-vnext");
  await seedSipaVnext({ cleanup: true });
};
