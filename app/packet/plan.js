import {
  caption, identifier, identifiers, integer, record, InputError,
} from "../registry/fields.js";
import { readScope } from "../policy/scope.js";

export function readPlan(raw) {
  record(raw, "编排单");
  return {
    id: identifier(raw.id, "资料包编号"),
    title: caption(raw.title, "资料包名称"),
    scope: readScope(raw.scope),
    budget: integer(raw.budget, "交付额度", 1, 999),
    articles: identifiers(raw.articles, "编排文章", 80),
    version: integer(raw.version, "编排版次", 1, 1000000),
  };
}

export function changePlan(raw, changes) {
  const plan = readPlan(raw);
  return readPlan({
    ...plan,
    title: changes.title ?? plan.title,
    scope: changes.scope ?? plan.scope,
    budget: changes.budget ?? plan.budget,
    articles: changes.articles ?? plan.articles,
    version: plan.version + 1,
  });
}

export function positionArticle(raw, articleId, step) {
  const plan = readPlan(raw);
  const index = plan.articles.indexOf(articleId);
  if (index < 0) {
    throw new InputError("编排文章", "文章不在本编排单内");
  }
  integer(step, "移动方向", -1, 1);
  const target = index + step;
  if (target < 0 || target >= plan.articles.length || target === index) {
    throw new InputError("编排文章", "无法再向该方向移动");
  }
  plan.articles.splice(index, 1);
  plan.articles.splice(target, 0, articleId);
  return changePlan(plan, { articles: plan.articles });
}
