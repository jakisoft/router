import { NextResponse } from "next/server";
import {
  getInjectRules,
  upsertInjectRule,
  toggleInjectRule,
  reorderInjectRules,
  deleteInjectRule,
  getInjectModelPrompts,
  getInjectUserPrompts,
  getInjectPrefixPrompts,
  getInjectGlobal,
  getInjectKeyModelPrompts,
  setInjectModelPrompt,
  setInjectUserPrompt,
  setInjectPrefixPrompt,
  setInjectGlobal,
  setInjectKeyModelPrompt,
  deleteInjectModelPrompt,
  deleteInjectUserPrompt,
  deleteInjectPrefixPrompt,
  deleteInjectKeyModelPrompt,
  getInjectVariants,
  setInjectVariant,
  deleteInjectVariant,
  getPromptTemplates,
  upsertPromptTemplate,
  deletePromptTemplate,
  resolvePromptInjections,
} from "@/lib/db/repos/promptInjectRepo.js";
import { getModelInfo, getComboModels } from "@/sse/services/model.js";
import { getSecurityConfig, updateSecurityConfig } from "@/lib/localDb";
import { invalidateSecurityConfigCache } from "@/lib/securityEngine";

function buildMergedPreview(stack = []) {
  const singles = stack.filter((p) => p && p.mode !== "chat" && p.text);
  const replaces = singles.filter((p) => p.position === "replace");
  const prepends = singles.filter((p) => p.position === "prepend");
  const appends = singles.filter((p) => p.position !== "prepend" && p.position !== "replace");
  const sections = [];
  if (replaces.length) sections.push(replaces.map((p) => p.text).join("\n\n"));
  if (prepends.length) sections.push(prepends.map((p) => p.text).join("\n\n"));
  if (appends.length) sections.push(appends.map((p) => p.text).join("\n\n"));
  return sections.join("\n\n");
}

export async function GET(request) {
  try {
    const [global, rules, userPrompts, prefixPrompts, prompts, keyModelPrompts, variants, templates, secConfig] = await Promise.all([
      getInjectGlobal(),
      getInjectRules(),
      getInjectUserPrompts(),
      getInjectPrefixPrompts(),
      getInjectModelPrompts(),
      getInjectKeyModelPrompts(),
      getInjectVariants(),
      getPromptTemplates(),
      getSecurityConfig(),
    ]);

    const guardConfig = {
      promptGuardMode: secConfig.promptGuardMode,
      promptGuardAutoBanThreshold: secConfig.promptGuardAutoBanThreshold,
      promptAutoHarden: secConfig.promptAutoHarden,
      promptOutputLeakGuard: secConfig.promptOutputLeakGuard,
      promptStripClientSystem: secConfig.promptStripClientSystem,
    };

    const { searchParams } = new URL(request.url);
    if (searchParams.get("preview") === "1") {
      const inputModel = String(searchParams.get("model") || "").trim();
      const keyId = String(searchParams.get("keyId") || "").trim() || null;
      let targetModel = inputModel;
      let variantName = null;
      if (inputModel && variants[inputModel] && variants[inputModel].enabled !== false) {
        variantName = inputModel;
        targetModel = variants[inputModel].model;
      }
      const comboModels = targetModel ? await getComboModels(targetModel).catch(() => null) : null;
      const comboName = comboModels ? targetModel : null;
      const sampleModel = comboModels?.[0] || targetModel;
      const info = sampleModel ? await getModelInfo(sampleModel).catch(() => ({})) : {};
      const prefixSource = inputModel.includes("/") ? inputModel : sampleModel.includes("/") ? sampleModel : "";
      const prefix = prefixSource ? prefixSource.slice(0, prefixSource.indexOf("/")) : null;
      const resolvedModel = info?.provider && info?.model ? `${info.provider}/${info.model}` : sampleModel;
      const stack = await resolvePromptInjections({
        apiKeyId: keyId,
        prefix,
        provider: info?.provider || null,
        requestedModel: inputModel || sampleModel,
        resolvedModel,
        bareModel: info?.model || (sampleModel.includes("/") ? sampleModel.slice(sampleModel.indexOf("/") + 1) : sampleModel),
        comboName,
        variantName,
      });
      return NextResponse.json({
        stack,
        mergedPreview: buildMergedPreview(stack),
        resolution: {
          inputModel,
          resolvedModel,
          provider: info?.provider || null,
          prefix,
          comboName,
          variantName,
        },
        guardConfig,
      });
    }

    return NextResponse.json({
      global,
      rules,
      userPrompts,
      prefixPrompts,
      prompts,
      keyModelPrompts,
      variants,
      templates,
      guardConfig,
    });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
    if (body.guardConfig !== undefined) {
      const updated = await updateSecurityConfig(body.guardConfig);
      invalidateSecurityConfigCache();
      return NextResponse.json({
        guardConfig: {
          promptGuardMode: updated.promptGuardMode,
          promptGuardAutoBanThreshold: updated.promptGuardAutoBanThreshold,
          promptAutoHarden: updated.promptAutoHarden,
          promptOutputLeakGuard: updated.promptOutputLeakGuard,
          promptStripClientSystem: updated.promptStripClientSystem,
        },
      });
    }
    if (body.rule !== undefined) {
      const saved = await upsertInjectRule(body.rule);
      if (!saved) return NextResponse.json({ error: "Rule name and prompt content are required" }, { status: 400 });
      return NextResponse.json({ rule: saved });
    }
    if (body.toggleRule && body.toggleRule.id) {
      const saved = await toggleInjectRule(body.toggleRule.id, body.toggleRule.enabled);
      if (!saved) return NextResponse.json({ error: "Rule not found" }, { status: 404 });
      return NextResponse.json({ rule: saved });
    }
    if (Array.isArray(body.reorderRuleIds)) {
      const saved = await reorderInjectRules(body.reorderRuleIds);
      return NextResponse.json({ rules: saved });
    }
    if (body.global !== undefined) {
      const saved = await setInjectGlobal(body.global);
      return NextResponse.json({ global: saved });
    }
    if (body.template) {
      const saved = await upsertPromptTemplate(body.template);
      return NextResponse.json({ template: saved });
    }
    if (body.variant) {
      const saved = await setInjectVariant(body.variant);
      return NextResponse.json({ variant: saved });
    }
    if (body.prefix) {
      const saved = await setInjectPrefixPrompt(body.prefix, body);
      return NextResponse.json({ prefixPrompt: saved });
    }
    if (body.keyId && body.model) {
      const saved = await setInjectKeyModelPrompt(body.keyId, body.model, body);
      return NextResponse.json({ keyModelPrompt: saved });
    }
    if (body.keyId) {
      const saved = await setInjectUserPrompt(body.keyId, body);
      return NextResponse.json({ userPrompt: saved });
    }
    if (body.model) {
      const saved = await setInjectModelPrompt(body.model, body);
      return NextResponse.json({ modelPrompt: saved });
    }
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { searchParams } = new URL(request.url);
    const ruleId = searchParams.get("ruleId");
    const clearGlobal = searchParams.get("global");
    const variant = searchParams.get("variant");
    const prefix = searchParams.get("prefix");
    const model = searchParams.get("model");
    const keyId = searchParams.get("keyId");
    const templateId = searchParams.get("templateId");

    if (ruleId) {
      await deleteInjectRule(ruleId);
      return NextResponse.json({ success: true });
    }
    if (clearGlobal === "1") {
      await deleteInjectGlobal();
      return NextResponse.json({ success: true });
    }
    if (templateId) {
      await deletePromptTemplate(templateId);
      return NextResponse.json({ success: true });
    }
    if (variant) {
      await deleteInjectVariant(variant);
      return NextResponse.json({ success: true });
    }
    if (prefix) {
      await deleteInjectPrefixPrompt(prefix);
      return NextResponse.json({ success: true });
    }
    if (keyId && model) {
      await deleteInjectKeyModelPrompt(keyId, model);
      return NextResponse.json({ success: true });
    }
    if (keyId) {
      await deleteInjectUserPrompt(keyId);
      return NextResponse.json({ success: true });
    }
    if (model) {
      await deleteInjectModelPrompt(model);
      return NextResponse.json({ success: true });
    }
    return NextResponse.json({ error: "Missing parameter" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
