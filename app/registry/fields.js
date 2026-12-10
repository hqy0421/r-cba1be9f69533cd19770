export class InputError extends Error {
  constructor(field, message) {
    super(field + "：" + message);
    this.name = "InputError";
    this.field = field;
  }
}

export function record(value, field) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new InputError(field, "需要对象");
  }
  return value;
}

export function list(value, field, maximum = 500) {
  if (!Array.isArray(value)) {
    throw new InputError(field, "需要列表");
  }
  if (value.length > maximum) {
    throw new InputError(field, "条目超过上限 " + maximum);
  }
  return value;
}

export function identifier(value, field) {
  if (typeof value !== "string" || !/^[a-z][a-z0-9-]{0,47}$/.test(value)) {
    throw new InputError(field, "使用以小写字母开头的本站标识，最长 48 位");
  }
  return value;
}

export function caption(value, field, limit = 140) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > limit) {
    throw new InputError(field, "需要 1 至 " + limit + " 字的文本");
  }
  return value.trim();
}

export function integer(value, field, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new InputError(field, "需要 " + minimum + " 至 " + maximum + " 的整数");
  }
  return value;
}

export function choice(value, field, options) {
  if (!options.includes(value)) {
    throw new InputError(field, "可选值为 " + options.join("、"));
  }
  return value;
}

export function flag(value, field) {
  if (typeof value !== "boolean") {
    throw new InputError(field, "需要布尔值");
  }
  return value;
}

export function uniqueRows(rows, field, key = "id") {
  const seen = new Set();
  for (const row of rows) {
    const value = row[key];
    if (seen.has(value)) {
      throw new InputError(field, "标识重复 " + value);
    }
    seen.add(value);
  }
  return rows;
}

export function identifiers(value, field, maximum = 100) {
  const entries = list(value, field, maximum).map(item => identifier(item, field));
  if (new Set(entries).size !== entries.length) {
    throw new InputError(field, "列表中有重复标识");
  }
  return entries;
}

export function oneOfRows(rows, id, field) {
  const match = rows.find(row => row.id === id);
  if (!match) {
    throw new InputError(field, "找不到记录 " + id);
  }
  return match;
}

export function nextSerial(rows, key) {
  return rows.reduce((highest, row) => Math.max(highest, row[key]), 0) + 1;
}
