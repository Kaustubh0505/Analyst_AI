import { LoaderCircle } from "lucide-react";

export function LoadingIcon() {
  return <LoaderCircle className="loading-icon" size={16} aria-hidden="true" />;
}

export function LoadingStatus({ label, detail, progress, className = "" }: {
  label: string;
  detail?: string;
  progress?: number;
  className?: string;
}) {
  return <div className={`loading-status ${className}`}>
    <div className="loading-label">
      {progress === undefined && <LoadingIcon />}
      <p role="status">{label}{detail && <span className="loading-detail">{detail}</span>}</p>
      {progress !== undefined && <span className="loading-percent" aria-hidden="true">{progress}%</span>}
    </div>
    {progress !== undefined && <progress aria-label={label} max={100} value={progress} />}
  </div>;
}
