// TODO [tech] TO REMOVE
export const prettyPrintDate = (date: string | number | Date) => {
  const event = new Date(date);
  const options = {
    hour: "2-digit" as const,
    minute: "2-digit" as const,
    year: "numeric" as const,
    month: "short" as const,
    day: "numeric" as const,
  };

  return event.toLocaleDateString("fr-FR", options);
};

export const formatDateDayMonthYear = (date: string | Date) => {
  return new Date(date).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
};

export const formatDateHourMinutesSecondsMs = (date: string) => {
  const d = new Date(date);

  return Intl.DateTimeFormat("fr-FR", {
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).format(d);
};
