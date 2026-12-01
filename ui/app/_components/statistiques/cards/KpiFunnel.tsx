import styles from "./KpiFunnel.module.css";

export const kpiFunnelCardClassName = styles.kpi;

interface KpiFunnelProps {
  title: string;
  subtitle?: string;
  chart?: React.ReactNode;
  children: React.ReactNode;
}

export function KpiFunnel({ title, subtitle, chart, children }: KpiFunnelProps) {
  return (
    <div className={styles.funnel}>
      <h3 className={styles.title}>{title}</h3>
      {subtitle && <p className={styles.subtitle}>{subtitle}</p>}
      {chart}
      <div className={styles.kpis}>{children}</div>
    </div>
  );
}
