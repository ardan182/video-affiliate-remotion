import type { Project } from "./types";

const numberFormat = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

export const formatBytes = (bytes: number): string => {
  if (!bytes) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const exponent = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024)),
  );
  const value = bytes / 1024 ** exponent;
  return `${numberFormat.format(value)} ${units[exponent]}`;
};

export const formatClock = (milliseconds: number): string => {
  const totalSeconds = Math.max(0, Math.round(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

export const formatDurationShort = (milliseconds: number): string => {
  const seconds = Math.max(0, Math.round(milliseconds / 1000));
  if (seconds < 60) return `${seconds} dtk`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return rest === 0 ? `${minutes} mnt` : `${minutes} mnt ${rest} dtk`;
};

export const formatDate = (isoDate: string): string => {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
};

export const resolutionLabel = (width: number, height: number): string =>
  `${width} × ${height}`;

const greatestCommonDivisor = (a: number, b: number): number =>
  b === 0 ? a : greatestCommonDivisor(b, a % b);

export const ratioLabel = (width: number, height: number): string => {
  if (!width || !height) return "—";
  const divisor = greatestCommonDivisor(width, height);
  return `${width / divisor}:${height / divisor}`;
};

export const orientationLabel = (width: number, height: number): string => {
  if (height > width) return "Vertikal";
  if (width > height) return "Horizontal";
  return "Persegi";
};

export type ProjectStatus = {
  label: string;
  tone: "neutral" | "ok" | "info" | "warn" | "bad";
};

export const getProjectStatus = (project: Project): ProjectStatus => {
  if (project.missing) return { label: "Folder hilang", tone: "bad" };
  if (!project.video) return { label: "Belum ada video", tone: "warn" };
  if (project.renders.length > 0) return { label: "Sudah dirender", tone: "ok" };
  if (project.hasCaptions) return { label: "Siap diedit", tone: "info" };
  if (project.hasVoice) return { label: "VO siap", tone: "info" };
  if (project.hasScript) return { label: "Naskah siap", tone: "info" };
  return { label: "Video siap", tone: "ok" };
};

export const estimateSpeechSeconds = (
  text: string,
  language: "id" | "en",
): number => {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const wordsPerSecond = language === "en" ? 2.6 : 2.4;
  return Math.max(0, Math.round(words / wordsPerSecond));
};

export const countWords = (text: string): number =>
  text.trim().split(/\s+/).filter(Boolean).length;
