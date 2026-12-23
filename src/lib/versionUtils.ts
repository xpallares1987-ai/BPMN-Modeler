/**
 * @fileoverview Semantic Versioning Utilities - Atlas-Logistics Platform
 * 
 * Provides robust semantic version calculation, parsing, auto-incrementation,
 * and formatting for BPMN, DMN, and Form models within the enterprise logistics platform.
 *
 * @author Atlas-Logistics Architecture Council
 * @license Proprietary - Enterprise SCM Standards
 */

import { VersionSnapshot } from './storage';

export interface ParsedVersion {
  major: number;
  minor: number;
  patch: number;
  prerelease?: string;
  raw: string;
}

/**
 * Parses a semantic version string (e.g. "v1.2.3", "1.0.0", "v2.1.0-rc1").
 */
export function parseVersionString(versionStr?: string): ParsedVersion | null {
  if (!versionStr || typeof versionStr !== 'string') return null;
  const clean = versionStr.trim();
  const match = clean.match(/^v?(\d+)\.(\d+)(?:\.(\d+))?(?:-([a-zA-Z0-9.-]+))?$/);
  if (!match) return null;

  return {
    major: parseInt(match[1], 10),
    minor: parseInt(match[2], 10),
    patch: match[3] ? parseInt(match[3], 10) : 0,
    prerelease: match[4] || undefined,
    raw: clean.startsWith('v') ? clean : `v${clean}`
  };
}

/**
 * Formats major, minor, patch and optional prerelease into a canonical version identifier ("v1.0.0").
 */
export function formatVersionString(
  major: number, 
  minor: number, 
  patch: number, 
  prerelease?: string
): string {
  const base = `v${Math.max(0, major)}.${Math.max(0, minor)}.${Math.max(0, patch)}`;
  return prerelease ? `${base}-${prerelease}` : base;
}

/**
 * Extracts the latest version identifier from an array of snapshots (most recent first).
 */
export function getLatestVersionString(snapshots: VersionSnapshot[]): string {
  if (!snapshots || snapshots.length === 0) return 'v1.0.0';
  for (const s of snapshots) {
    if (s.version) {
      return s.version.startsWith('v') ? s.version : `v${s.version}`;
    }
  }
  return `v1.0.${Math.max(0, snapshots.length - 1)}`;
}

/**
 * Generates the next version identifier based on previous version snapshots and a bump type.
 *
 * @param snapshots - Existing version snapshots list (newest first).
 * @param bump - 'patch' | 'minor' | 'major'. Default is 'patch'.
 * @param prerelease - Optional prerelease label (e.g., 'rc', 'alpha').
 */
export function getNextVersionIdentifier(
  snapshots: VersionSnapshot[] = [],
  bump: 'patch' | 'minor' | 'major' = 'patch',
  prerelease?: string
): string {
  if (!snapshots || snapshots.length === 0) {
    return formatVersionString(1, 0, 0, prerelease);
  }

  // Find the latest valid semver in snapshots
  let parsedLatest: ParsedVersion | null = null;
  for (const s of snapshots) {
    if (s.version) {
      const parsed = parseVersionString(s.version);
      if (parsed) {
        parsedLatest = parsed;
        break;
      }
    }
  }

  if (!parsedLatest) {
    // If no prior semver exists, use snapshot count to seed version
    return formatVersionString(1, 0, snapshots.length, prerelease);
  }

  let { major, minor, patch } = parsedLatest;
  switch (bump) {
    case 'major':
      major += 1;
      minor = 0;
      patch = 0;
      break;
    case 'minor':
      minor += 1;
      patch = 0;
      break;
    case 'patch':
    default:
      patch += 1;
      break;
  }

  return formatVersionString(major, minor, patch, prerelease);
}

/**
 * Normalizes user-entered version identifier or calculates next version if empty.
 */
export function normalizeVersionIdentifier(
  userInput?: string,
  snapshots: VersionSnapshot[] = [],
  bump: 'patch' | 'minor' | 'major' = 'patch'
): string {
  if (userInput && userInput.trim()) {
    const trimmed = userInput.trim();
    return trimmed.startsWith('v') ? trimmed : `v${trimmed}`;
  }
  return getNextVersionIdentifier(snapshots, bump);
}
