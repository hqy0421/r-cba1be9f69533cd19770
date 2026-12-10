export function element(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content !== undefined) node.textContent = String(content);
  return node;
}

export function group(className, ...children) {
  const node = element("div", className);
  node.append(...children.filter(child => child !== null && child !== undefined));
  return node;
}

export function heading(level, text) {
  return element("h" + level, null, text);
}

export function text(value, className = "") {
  return element("p", className, value);
}

export function status(value, ok) {
  return element("span", "status " + (ok ? "allowed" : "held"), value);
}

export function token(value) {
  return element("code", "token", value);
}

export function button(label, action, options = {}) {
  const node = element("button", options.primary ? "primary" : "secondary", label);
  node.type = "button";
  node.disabled = Boolean(options.disabled);
  if (options.id) node.id = options.id;
  if (options.description) node.title = options.description;
  node.addEventListener("click", action);
  return node;
}

export function panel(title, ...children) {
  const node = element("section", "panel");
  node.append(heading(3, title), ...children);
  return node;
}

export function folded(title, ...children) {
  const node = element("details", "folded");
  node.append(element("summary", "", title), ...children);
  return node;
}

export function labeled(labelText, input, hint) {
  const label = element("label", "field");
  label.append(element("span", "field-label", labelText), input);
  if (hint) label.append(element("small", "", hint));
  return label;
}

export function input(value, options = {}) {
  const node = element("input", "input");
  node.type = options.type ?? "text";
  node.value = String(value ?? "");
  if (options.maxLength) node.maxLength = options.maxLength;
  if (options.placeholder) node.placeholder = options.placeholder;
  if (options.min !== undefined) node.min = String(options.min);
  if (options.max !== undefined) node.max = String(options.max);
  if (options.required) node.required = true;
  return node;
}

export function textarea(value, rows, maxLength) {
  const node = element("textarea", "input");
  node.value = value;
  node.rows = rows;
  node.maxLength = maxLength;
  return node;
}

export function select(options, value, label) {
  const node = element("select", "input");
  if (label) node.setAttribute("aria-label", label);
  for (const option of options) {
    const item = element("option", "", option.label);
    item.value = option.value;
    node.append(item);
  }
  node.value = value;
  return node;
}

export function checkbox(labelText, checked, value) {
  const node = element("input");
  node.type = "checkbox";
  node.checked = checked;
  node.value = value;
  const label = element("label", "check");
  label.append(node, document.createTextNode(labelText));
  return { label, node };
}

export function table(headers, rows, empty) {
  const tableNode = element("table", "data-table");
  const head = element("thead");
  const first = element("tr");
  for (const title of headers) {
    const column = element("th", "", title);
    column.scope = "col";
    first.append(column);
  }
  head.append(first);
  const body = element("tbody");
  for (const row of rows) {
    const tr = element("tr");
    for (const value of row) {
      const cell = element("td");
      if (value instanceof Node) cell.append(value);
      else cell.textContent = String(value);
      tr.append(cell);
    }
    body.append(tr);
  }
  if (!rows.length) {
    const tr = element("tr");
    const cell = element("td", "empty", empty);
    cell.colSpan = headers.length;
    tr.append(cell);
    body.append(tr);
  }
  tableNode.append(head, body);
  return group("table-wrap", tableNode);
}

export function submitForm(label, fields, action, options = {}) {
  const form = element("form", "editor");
  const save = element("button", options.primary ? "primary" : "secondary", label);
  save.type = "submit";
  if (options.id) save.id = options.id;
  form.append(...fields, group("controls", save));
  form.addEventListener("submit", event => {
    event.preventDefault();
    action();
  });
  return form;
}

export function stats(items) {
  const row = element("dl", "stats");
  for (const [label, value] of items) {
    const block = element("div", "stat");
    block.append(element("dt", "", label), element("dd", "", value));
    row.append(block);
  }
  return row;
}

export function choiceList(items, selected, action) {
  const nav = element("nav", "choices");
  nav.setAttribute("aria-label", "记录选择");
  for (const item of items) {
    const active = item.id === selected;
    const control = button(item.title, () => action(item.id));
    control.className = active ? "choice current" : "choice";
    control.append(element("small", "", item.note));
    if (active) control.setAttribute("aria-current", "true");
    nav.append(control);
  }
  if (!items.length) nav.append(text("没有符合条件的记录", "empty"));
  return nav;
}

export function downloadJson(name, value) {
  const bytes = JSON.stringify(value, null, 2) + "\n";
  const blob = new Blob([bytes], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = element("a");
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
