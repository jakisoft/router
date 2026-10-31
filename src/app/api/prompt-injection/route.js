import { NextResponse } from "next/server";
import {
  getInjectModelPrompts,
  getInjectUserPrompts,
  getInjectGlobal,
  getInjectKeyModelPrompts,
  setInjectModelPrompt,
  setInjectUserPrompt,
  setInjectGlobal,
  setInjectKeyModelPrompt,
  deleteInjectModelPrompt,
  deleteInjectUserPrompt,
  deleteInjectKeyModelPrompt,
  getInjectVariants,
  setInjectVariant,
  deleteInjectVariant,
  migrateModelPromptsToVariants,
  getPromptTemplates,
  upsertPromptTemplate,
  deletePromptTemplate,
} from "@/lib/db/repos/promptInjectRepo.js";
import { selectPromptInjections } from "@/lib/db/repos/promptInjectRepo.js";

export async function GET(request) {
  try {
    await migrateModelPromptsToVariants().catch(() => {});
    const [global, userPrompts, prompts, keyModelPrompts, variants, templates] = await Promise.all([
      getInjectGlobal(),
      getInjectUserPrompts(),
      getInjectModelPrompts(),
      getInjectKeyModelPrompts(),
      getInjectVariants(),
      getPromptTemplates(),
    ]);

    const { searchParams } = new URL(request.url);
    if (searchParams.get("preview") === "1") {
      const model = searchParams.get("model") || "";
      const keyId = searchParams.get("keyId") || "";
      const stack = selectPromptInjections(
        { global, byKey: userPrompts, byModel: prompts, byKeyModel: keyModelPrompts, byVariant: variants },
        { requestedModel: model, resolvedModel: model, apiKeyId: keyId }
      );
      return NextResponse.json({ stack });
    }

    return NextResponse.json({ global, userPrompts, prompts, keyModelPrompts, variants, templates });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const body = await request.json();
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
