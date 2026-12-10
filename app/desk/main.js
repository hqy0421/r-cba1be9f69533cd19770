import initial from "../../fixtures/workspace.json" with { type: "json" };
import { DeskSession, STORAGE_KEY } from "./session.js";
import { auditView, startView } from "./activity.js";
import { backupView, recoveryPrompt } from "./backup.js";
import { catalogView } from "../registry/view.js";
import { helpView } from "../help/view.js";
import { continuityView } from "../help/continuity-view.js";
import { packetView } from "../packet/view.js";
import { revalidationView } from "../packet/revalidation-view.js";
import { historyView } from "../history/view.js";
import { shelfReviewView } from "../history/inspection-view.js";
import { button, element, group, panel, status, text } from "./elements.js";

const VIEWS = {
  home: { title: "概况", render: startView },
  help: { title: "帮助文章", render: helpView },
  packet: { title: "资料编排", render: packetView },
  deliveries: { title: "交付复审", render: revalidationView },
  history: { title: "历史书签", render: historyView },
  shelf: { title: "认领复查", render: shelfReviewView },
  catalog: { title: "登记册", render: catalogView },
  continuity: { title: "正式版复查", render: continuityView },
  audit: { title: "业务流水", render: auditView },
  backup: { title: "工作副本", render: backupView },
};

function routeKey() {
  const requested = location.hash.slice(1);
  return Object.hasOwn(VIEWS, requested) ? requested : "home";
}

function syncNav(key, navigation) {
  const active = navigation.querySelector("[aria-current]");
  if (active) active.removeAttribute("aria-current");
  const links = [...navigation.querySelectorAll("a")];
  const selected = links.find(link => link.hash === "#" + key);
  if (selected) selected.setAttribute("aria-current", "page");
}

class Workbench {
  constructor(session, view, navigation, notice) {
    this.session = session;
    this.view = view;
    this.navigation = navigation;
    this.notice = notice;
    this.clearViewState();
  }

  clearViewState() {
    this.selections = new Map();
    this.filters = {
      ledger: "",
      catalog: { query: "", area: "", state: "" },
      eventKind: "",
      eventResult: "",
    };
    this.incoming = null;
    this.incomingId = null;
    this.message = null;
    this.inspectResult = null;
    this.opening = null;
  }

  selected(kind, items) {
    const wanted = this.selections.get(kind);
    return items.find(item => item.id === wanted) ?? items[0] ?? null;
  }

  choose(kind, id) {
    this.selections.set(kind, id);
    this.message = null;
    this.render();
    this.view.querySelector(".choice[aria-current]")?.focus();
  }

  act(operation) {
    const focus = document.activeElement?.id;
    try {
      const result = operation();
      this.message = result?.detail ? { ok: result.ok, detail: result.detail } : null;
    } catch (error) {
      this.message = { ok: false, detail: error.message };
    }
    this.render();
    if (focus) document.getElementById(focus)?.focus();
  }

  run(operation) {
    this.act(() => {
      this.inspectResult = null;
      this.opening = null;
      return operation();
    });
  }

  render() {
    const key = routeKey();
    this.view.dataset.view = key;
    syncNav(key, this.navigation);
    document.title = VIEWS[key].title + " · RedirectBudget";
    this.notice.replaceChildren();
    if (this.message) {
      this.notice.append(status(this.message.ok ? "完成" : "暂缓", this.message.ok), text(this.message.detail));
    }
    this.view.replaceChildren(VIEWS[key].render(this));
    document.documentElement.dataset.ready = "true";
  }
}

function recover(view, error) {
  const { title, body, help } = recoveryPrompt(error);
  const save = button("下载原件", () => {
    const original = localStorage.getItem(STORAGE_KEY);
    if (original === null) return;
    const blob = new Blob([original], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = element("a");
    link.href = url;
    link.download = "redirect-budget-workspace-original.json";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const forget = button("确认清除并载入演示副本", () => {
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });
  view.replaceChildren(title, body, help, panel("保存前请核对", group("controls", save, forget)));
}

function attach() {
  const view = document.querySelector("main");
  const navigation = document.querySelector("#primary-nav");
  const notice = document.querySelector("#notice");
  let session;
  try {
    session = new DeskSession(initial, localStorage);
  } catch (error) {
    recover(view, error);
    return;
  }
  const ui = new Workbench(session, view, navigation, notice);
  document.querySelector(".skip").addEventListener("click", event => {
    event.preventDefault();
    view.focus();
    view.scrollIntoView();
  });
  window.addEventListener("hashchange", () => {
    ui.message = null;
    ui.render();
    view.focus();
  });
  window.addEventListener("storage", event => {
    if (event.storageArea !== localStorage || (event.key && event.key !== STORAGE_KEY)) return;
    ui.message = { ok: false, detail: "另一窗口已更新工作副本。重新载入后可继续操作。" };
    ui.render();
  });
  ui.render();
}

attach();
