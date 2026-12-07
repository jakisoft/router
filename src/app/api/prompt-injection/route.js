import { NextResponse } from "next/server";
import {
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
  migrateModelPromptsToVariants,
  getPromptTemplates,
  upsertPromptTemplate,
  deletePromptTemplate,
  selectPromptInjections,
} from "@/lib/db/repos/promptInjectRepo.js";
import { getSecurityConfig, updateSecurityConfig } from "@/lib/localDb";
import { invalidateSecurityConfigCache } from "@/lib/securityEngine";

export async function GET(request) {
  try {
    await migrateModelPromptsToVariants().catch(() => {});
    const [global, userPrompts, prefixPrompts, prompts, keyModelPrompts, variants, templates, secConfig] = await Promise.all([
      getInjectGlobal(),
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
      const model = searchParams.get("model") || "";
      const keyId = searchParams.get("keyId") || "";
      const stack = selectPromptInjections(
        { global, byKey: userPrompts, byPrefix: prefixPrompts, byModel: prompts, byKeyModel: keyModelPrompts, byVariant: variants },
        { requestedModel: model, resolvedModel: model, apiKeyId: keyId }
      );
      return NextResponse.json({ stack, guardConfig });
    }

    return NextResponse.json({
      global,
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
    const variant = searchParams.get("variant");
    const prefix = searchParams.get("prefix");
    const model = searchParams.get("model");
    const keyId = searchParams.get("keyId");
    const templateId = searchParams.get("templateId");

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
