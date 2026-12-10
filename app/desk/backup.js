import { parseWorkspace, workspaceCounts } from "./workspace.js";
import {
  button, downloadJson, element, group, heading, labeled, panel, status, table, text,
} from "./elements.js";

const FILE_LIMIT = 16000000;

function comparison(current, incoming) {
  const existing = workspaceCounts(current);
  const candidate = workspaceCounts(incoming);
  return table(["内容", "当前副本", "待载入副本"], [
    ["登记册版本", current.catalog.revision, incoming.catalog.revision],
    ...[
      ["页面", "routes"],
      ["帮助草案", "drafts"],
      ["正式版记录", "editions"],
      ["已交付资料", "deliveries"],
      ["已认领旧簿", "receipts"],
      ["操作流水", "events"],
    ].map(([label, field]) => [
      label,
      existing[field],
      candidate[field],
    ]),
  ], "");
}

export function backupView(ui) {
  const picker = element("input", "input");
  picker.type = "file";
  picker.accept = "application/json,.json";
  picker.addEventListener("change", async () => {
    const file = picker.files[0];
    if (!file) return;
    const fileId = Symbol("当前工作副本");
    ui.incomingId = fileId;
    ui.incoming = null;
    try {
      if (file.size > FILE_LIMIT) throw new Error("文件大小超过本地副本上限");
      const source = await file.text();
      if (ui.incomingId !== fileId) return;
      const data = parseWorkspace(source);
      ui.incoming = { name: file.name, source, data };
      ui.message = { ok: true, detail: "文件结构和业务引用已通过初步核对。" };
    } catch (error) {
      if (ui.incomingId !== fileId) return;
      ui.message = { ok: false, detail: error.message };
    }
    ui.render();
  });
  const current = ui.session.state;
  const save = button("下载工作副本", () => downloadJson(
    "redirect-budget-workspace-" + current.sequence + ".json", current,
  ));
  const blocks = [
    heading(2, "工作副本"),
    panel("备份", text("文件包含登记册、草案、正式记录和近期流水。"), save),
    panel("核对本地文件", labeled("选择副本", picker)),
  ];
  if (ui.incoming) {
    const candidate = ui.incoming;
    const apply = button("载入这个副本", () => ui.act(() => {
      ui.session.restore(candidate.source);
      ui.clearViewState();
      return { ok: true, detail: "已载入 " + candidate.name };
    }), { primary: true, id: "restore-workspace" });
    const cancel = button("取消载入", () => {
      ui.incoming = null;
      ui.incomingId = null;
      ui.message = null;
      ui.render();
    });
    blocks.push(panel("载入确认",
      status(candidate.name, true),
      comparison(current, candidate.data),
      text("载入后，这个浏览器中的工作副本会替换为文件中的记录。"),
      group("controls", apply, cancel),
    ));
  }
  return group("column", ...blocks);
}

export function recoveryPrompt(error) {
  const title = heading(2, "无法读取保存的工作副本");
  const body = text(error.message, "muted");
  const help = text("可下载现有原件核对，或清除此浏览器的副本后重新载入演示数据。");
  return { title, body, help };
}
