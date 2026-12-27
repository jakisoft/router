import { sanitizeMediaKinds } from "@/shared/constants/models";

function modelType(model) {
  return model?.kind || model?.type || "llm";
}

export function applyQoderModelNames(models, customModels, providerAlias) {
  if (providerAlias !== "qd" && providerAlias !== "qdcn") return models;
  const names = new Map(customModels
    .filter((model) => model.providerAlias === providerAlias && modelType(model) === "llm" && model.name && model.name !== model.id)
    .map((model) => [model.id, model.name]));
  return models.map((model) => names.has(model.id) ? { ...model, name: names.get(model.id) } : model);
}

export function getProviderCustomModelRows({
  customModels = [],
  modelAliases = {},
  providerAlias,
  builtInModels = [],
  type = "llm",
  includeLegacyAliases = true,
}) {
  const builtInIds = new Set(builtInModels.map((model) => model.id));
  const seenFullModels = new Set();
  const rows = [];

  for (const model of customModels) {
    if (!model?.id || model.providerAlias !== providerAlias) continue;
    const rowType = modelType(model);
    if (type && rowType !== type) continue;
    if (builtInIds.has(model.id)) continue;

    const fullModel = `${providerAlias}/${model.id}`;
    if (seenFullModels.has(fullModel)) continue;
    seenFullModels.add(fullModel);
    const existingAlias = Object.entries(modelAliases || {}).find(([, m]) => m === fullModel)?.[0] || "";
    rows.push({
      id: model.id,
      name: model.name || model.id,
      alias: existingAlias,
      fullModel,
      source: "custom",
      type: rowType,
      caps: model.caps || null,
      mediaKinds: sanitizeMediaKinds(model.mediaKinds),
      chatEnabled: model.chatEnabled !== false,
      transport: model.transport || "",
    });
  }

  if (!includeLegacyAliases) return rows;

  const prefix = `${providerAlias}/`;
  for (const [alias, fullModel] of Object.entries(modelAliases || {})) {
    if (typeof fullModel !== "string" || !fullModel.startsWith(prefix)) continue;
    const id = fullModel.slice(prefix.length);
    if (!id || builtInIds.has(id) || seenFullModels.has(fullModel)) continue;

    seenFullModels.add(fullModel);
    rows.push({
      id,
      alias,
      fullModel,
      source: "legacyAlias",
      type: type || "llm",
      caps: null,
      mediaKinds: [],
      chatEnabled: true,
      transport: "",
    });
  }

  return rows;
}
