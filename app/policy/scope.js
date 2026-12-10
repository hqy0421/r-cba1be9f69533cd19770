import { AREAS, CHANNELS, READERS } from "../registry/catalog.js";
import { choice, identifiers, record, InputError } from "../registry/fields.js";

export function readScope(raw) {
  record(raw, "使用范围");
  const areas = identifiers(raw.areas, "允许分区", AREAS.length);
  if (areas.length === 0) {
    throw new InputError("使用范围", "需要至少一个分区");
  }
  for (const area of areas) {
    choice(area, "允许分区", AREAS);
  }
  return {
    reader: choice(raw.reader, "目标读者", READERS),
    areas,
  };
}

export function contextFor(channel, raw) {
  return {
    ...readScope(raw),
    channel: choice(channel, "使用途径", CHANNELS),
  };
}

export function scopeReasons(route, context) {
  const issues = [];
  if (route.state === "retired") {
    issues.push("retired");
  }
  if (route.state === "paused") {
    issues.push("paused");
  }
  if (!context.areas.includes(route.area)) {
    issues.push("outside-area");
  }
  if (!route.readers.includes(context.reader)) {
    issues.push("reader-denied");
  }
  if (!route.channels.includes(context.channel)) {
    issues.push("channel-denied");
  }
  return issues;
}

export function scopeLabel(scope) {
  const reader = scope.reader === "staff" ? "内部" : "公开";
  return reader + " · " + scope.areas.map(area => ({
    manual: "手册",
    service: "服务",
    office: "内务",
  })[area]).join(" / ");
}
