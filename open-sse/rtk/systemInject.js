import { FORMATS } from "../translator/formats.js";
import { OPENAI_BLOCK, CLAUDE_BLOCK, RESPONSES_ITEM } from "../translator/schema/blocks.js";
import { ROLE } from "../translator/schema/roles.js";
const SEP = "\n\n";
export function injectSystemPrompt(body, format, prompt, position = "append") {
    try {
        if (!body || !prompt)
            return;
        if (typeof body !== "object")
            return;
        const pos = position === "prepend" || position === "replace" ? position : "append";
        if (isKiroBody(body) || format === FORMATS.KIRO) {
            injectKiroSystem(body, prompt, pos);
            return;
        }
        if (format === FORMATS.CLAUDE) {
            injectClaudeSystem(body, prompt, pos);
            return;
        }
        if (format === FORMATS.GEMINI || format === FORMATS.GEMINI_CLI
            || format === FORMATS.VERTEX || format === FORMATS.ANTIGRAVITY) {
            injectGeminiSystem(body, prompt, pos);
            return;
        }
        if (typeof body.instructions === "string") {
            injectInstructionsSystem(body, prompt, pos);
            return;
        }
        if (Array.isArray(body.messages)) {
            injectChatSystem(body, prompt, pos);
            return;
        }
        if (Array.isArray(body.input)) {
            injectResponsesInputSystem(body, prompt, pos);
            return;
        }
        if (typeof body.input === "string") {
            return;
        }
    }
    catch (_) {
    }
}
function isKiroBody(body) {
    if (!body || typeof body !== "object")
        return false;
    const cs = body.conversationState;
    if (!cs || typeof cs !== "object")
        return false;
    const historyTurn = Array.isArray(cs.history)
        && cs.history.some(it => it && (it.userInputMessage || it.assistantResponseMessage));
    return historyTurn || !!(cs.currentMessage && cs.currentMessage.userInputMessage);
}
function hasPrompt(haystack, prompt) {
    if (!haystack || typeof haystack !== "string")
        return false;
    if (haystack === prompt)
        return true;
    return haystack.split(SEP).includes(prompt);
}
function mergePromptText(curr, prompt, position = "append") {
    if (position === "replace")
        return prompt;
    if (!curr)
        return prompt;
    if (hasPrompt(curr, prompt))
        return curr;
    if (position === "prepend")
        return `${prompt}${SEP}${curr}`;
    return `${curr}${SEP}${prompt}`;
}
function injectInstructionsSystem(body, prompt, position = "append") {
    try {
        const curr = body.instructions;
        if (typeof curr !== "string")
            return;
        const next = mergePromptText(curr, prompt, position);
        if (next === curr)
            return;
        try {
            body.instructions = next;
        }
        catch (_) { }
    }
    catch (_) { }
}
function injectChatSystem(body, prompt, position = "append") {
    try {
        const arr = body.messages;
        if (!Array.isArray(arr))
            return;
        if (position !== "replace" && containsPromptInMessages(arr, prompt))
            return;
        let idx = -1;
        try {
            idx = arr.findIndex(m => m && (m.role === ROLE.SYSTEM || m.role === ROLE.DEVELOPER));
        }
        catch (_) {
            return;
        }
        if (idx >= 0) {
            applyToChatMessage(arr[idx], prompt, position);
        }
        else {
            try {
                arr.unshift({ role: ROLE.SYSTEM, content: prompt });
            }
            catch (_) { }
        }
    }
    catch (_) { }
}
function containsPromptInMessages(arr, prompt) {
    try {
        for (const m of arr) {
            if (!m || (m.role !== ROLE.SYSTEM && m.role !== ROLE.DEVELOPER))
                continue;
            const c = m.content;
            if (typeof c === "string" && hasPrompt(c, prompt))
                return true;
            if (Array.isArray(c)) {
                for (const part of c) {
                    if (part && typeof part.text === "string" && hasPrompt(part.text, prompt))
                        return true;
                }
            }
        }
    }
    catch (_) { }
    return false;
}
function applyToChatMessage(msg, prompt, position = "append") {
    try {
        if (!msg || typeof msg !== "object")
            return;
        if (position === "replace") {
            try {
                msg.content = prompt;
            }
            catch (_) { }
            return;
        }
        const c = msg.content;
        if (typeof c === "string") {
            const next = mergePromptText(c, prompt, position);
            if (next === c)
                return;
            try {
                msg.content = next;
            }
            catch (_) { }
            return;
        }
        if (Array.isArray(c)) {
            try {
                if (c.some(b => b && b.text === prompt))
                    return;
            }
            catch (_) { }
            try {
                if (position === "prepend")
                    c.unshift({ type: OPENAI_BLOCK.TEXT, text: prompt });
                else
                    c.push({ type: OPENAI_BLOCK.TEXT, text: prompt });
            }
            catch (_) { }
            return;
        }
        try {
            msg.content = prompt;
        }
        catch (_) { }
    }
    catch (_) { }
}
function injectResponsesInputSystem(body, prompt, position = "append") {
    try {
        const arr = body.input;
        if (!Array.isArray(arr))
            return;
        if (position !== "replace" && containsPromptInResponsesInput(arr, prompt))
            return;
        let idx = -1;
        try {
            idx = arr.findIndex(m => m && m.type === RESPONSES_ITEM.MESSAGE && (m.role === ROLE.SYSTEM || m.role === ROLE.DEVELOPER));
        }
        catch (_) {
            return;
        }
        if (idx >= 0) {
            applyToResponsesMessage(arr[idx], prompt, position);
        }
        else {
            const msg = { type: RESPONSES_ITEM.MESSAGE, role: ROLE.SYSTEM, content: [{ type: RESPONSES_ITEM.INPUT_TEXT, text: prompt }] };
            try {
                arr.unshift(msg);
            }
            catch (_) { }
        }
    }
    catch (_) { }
}
function containsPromptInResponsesInput(arr, prompt) {
    try {
        for (const item of arr) {
            if (!item || item.type !== RESPONSES_ITEM.MESSAGE)
                continue;
            if (item.role !== ROLE.SYSTEM && item.role !== ROLE.DEVELOPER)
                continue;
            const c = item.content;
            if (typeof c === "string" && hasPrompt(c, prompt))
                return true;
            if (Array.isArray(c)) {
                for (const part of c) {
                    if (part && typeof part.text === "string" && hasPrompt(part.text, prompt))
                        return true;
                }
            }
        }
    }
    catch (_) { }
    return false;
}
function applyToResponsesMessage(msg, prompt, position = "append") {
    try {
        if (!msg || typeof msg !== "object")
            return;
        if (position === "replace") {
            try {
                msg.content = [{ type: RESPONSES_ITEM.INPUT_TEXT, text: prompt }];
            }
            catch (_) { }
            return;
        }
        const c = msg.content;
        if (typeof c === "string") {
            const next = mergePromptText(c, prompt, position);
            if (next === c)
                return;
            try {
                msg.content = next;
            }
            catch (_) { }
            return;
        }
        if (Array.isArray(c)) {
            try {
                if (c.some(b => b && b.text === prompt))
                    return;
            }
            catch (_) { }
            try {
                if (position === "prepend")
                    c.unshift({ type: RESPONSES_ITEM.INPUT_TEXT, text: prompt });
                else
                    c.push({ type: RESPONSES_ITEM.INPUT_TEXT, text: prompt });
            }
            catch (_) { }
            return;
        }
        try {
            msg.content = [{ type: RESPONSES_ITEM.INPUT_TEXT, text: prompt }];
        }
        catch (_) { }
    }
    catch (_) { }
}
function injectClaudeSystem(body, prompt, position = "append") {
    try {
        if (position === "replace") {
            try {
                body.system = prompt;
            }
            catch (_) { }
            return;
        }
        const sys = body.system;
        if (typeof sys === "string") {
            const next = mergePromptText(sys, prompt, position);
            if (next === sys)
                return;
            try {
                body.system = next;
            }
            catch (_) { }
            return;
        }
        if (Array.isArray(sys)) {
            try {
                if (sys.some(b => b && b.text === prompt))
                    return;
            }
            catch (_) { }
            const block = { type: CLAUDE_BLOCK.TEXT, text: prompt };
            if (position === "prepend") {
                try {
                    sys.unshift(block);
                }
                catch (_) { }
                return;
            }
            let lastCacheIdx = -1;
            try {
                for (let i = sys.length - 1; i >= 0; i--) {
                    if (sys[i]?.cache_control) {
                        lastCacheIdx = i;
                        break;
                    }
                }
            }
            catch (_) { }
            try {
                if (lastCacheIdx >= 0)
                    sys.splice(lastCacheIdx, 0, block);
                else
                    sys.push(block);
            }
            catch (_) { }
            return;
        }
        try {
            body.system = prompt;
        }
        catch (_) { }
    }
    catch (_) { }
}
function injectGeminiSystem(body, prompt, position = "append") {
    try {
        let target = body;
        try {
            if (body.request && typeof body.request === "object")
                target = body.request;
        }
        catch (_) { }
        let useSnake = false;
        try {
            useSnake = Object.prototype.hasOwnProperty.call(target, "system_instruction");
        }
        catch (_) { }
        const key = useSnake ? "system_instruction" : "systemInstruction";
        if (position === "replace") {
            try {
                target[key] = { parts: [{ text: prompt }] };
            }
            catch (_) { }
            return;
        }
        let sys;
        try {
            sys = target[key];
        }
        catch (_) {
            sys = undefined;
        }
        if (sys && Array.isArray(sys.parts)) {
            try {
                if (sys.parts.some(p => p && p.text === prompt))
                    return;
            }
            catch (_) { }
            try {
                if (position === "prepend")
                    sys.parts.unshift({ text: prompt });
                else
                    sys.parts.push({ text: prompt });
            }
            catch (_) { }
            return;
        }
        try {
            target[key] = { parts: [{ text: prompt }] };
        }
        catch (_) { }
    }
    catch (_) { }
}
function injectKiroSystem(body, prompt, position = "append") {
    try {
        const cs = body.conversationState;
        let targetMsg = null;
        const hist = Array.isArray(cs?.history) ? cs.history : null;
        if (hist) {
            for (const item of hist) {
                if (item && item.userInputMessage) {
                    targetMsg = item.userInputMessage;
                    break;
                }
            }
        }
        if (!targetMsg && cs?.currentMessage?.userInputMessage) {
            targetMsg = cs.currentMessage.userInputMessage;
        }
        if (!targetMsg)
            return;
        const content = typeof targetMsg.content === "string" ? targetMsg.content : "";
        const next = mergePromptText(content, prompt, position);
        if (next === content)
            return;
        try {
            targetMsg.content = next;
        }
        catch (_) { }
    }
    catch (_) { }
}
export function injectChatTurns(body, format, turns) {
    try {
        if (!body || typeof body !== "object")
            return;
        const clean = (Array.isArray(turns) ? turns : []).filter(t => t && (t.role === ROLE.USER || t.role === ROLE.ASSISTANT)
            && typeof t.content === "string" && t.content.trim());
        if (!clean.length)
            return;
        if (isKiroBody(body) || format === FORMATS.KIRO)
            return;
        if (format === FORMATS.GEMINI || format === FORMATS.GEMINI_CLI
            || format === FORMATS.VERTEX || format === FORMATS.ANTIGRAVITY) {
            let target = body;
            try {
                if (body.request && typeof body.request === "object" && Array.isArray(body.request.contents)) {
                    target = body.request;
                }
            }
            catch (_) { }
            if (Array.isArray(target.contents)) {
                insertTurnsIntoContents(target.contents, clean);
                return;
            }
        }
        if (Array.isArray(body.messages)) {
            insertTurnsIntoMessages(body.messages, clean);
            return;
        }
        if (Array.isArray(body.input)) {
            insertTurnsIntoResponsesInput(body.input, clean);
            return;
        }
    }
    catch (_) { }
}
function insertTurnsIntoMessages(arr, turns) {
    let idx = 0;
    while (idx < arr.length && arr[idx] && (arr[idx].role === ROLE.SYSTEM || arr[idx].role === ROLE.DEVELOPER))
        idx++;
    let already = turns.length <= arr.length - idx;
    for (let i = 0; already && i < turns.length; i++) {
        const m = arr[idx + i];
        if (!m || m.role !== turns[i].role || m.content !== turns[i].content)
            already = false;
    }
    if (already)
        return;
    const block = turns.map(t => ({ role: t.role, content: t.content }));
    const next = arr[idx];
    const last = block[block.length - 1];
    if (next && next.role === last.role && typeof next.content === "string") {
        last.content = `${last.content}${SEP}${next.content}`;
        arr.splice(idx, 1);
    }
    arr.splice(idx, 0, ...block);
}
function insertTurnsIntoContents(contents, turns) {
    const block = turns.map(t => ({
        role: t.role === ROLE.ASSISTANT ? "model" : ROLE.USER,
        parts: [{ text: t.content }],
    }));
    let already = block.length <= contents.length;
    for (let i = 0; already && i < block.length; i++) {
        const c = contents[i];
        if (!c || c.role !== block[i].role || !Array.isArray(c.parts)
            || c.parts.length !== 1 || c.parts[0]?.text !== block[i].parts[0].text)
            already = false;
    }
    if (already)
        return;
    const next = contents[0];
    const last = block[block.length - 1];
    if (next && next.role === last.role && Array.isArray(next.parts)
        && next.parts.length === 1 && typeof next.parts[0]?.text === "string") {
        last.parts = [{ text: `${last.parts[0].text}${SEP}${next.parts[0].text}` }];
        contents.splice(0, 1);
    }
    contents.splice(0, 0, ...block);
}
function insertTurnsIntoResponsesInput(input, turns) {
    let idx = 0;
    while (idx < input.length && input[idx] && input[idx].type === RESPONSES_ITEM.MESSAGE
        && (input[idx].role === ROLE.SYSTEM || input[idx].role === ROLE.DEVELOPER))
        idx++;
    const block = turns.map(t => ({
        type: RESPONSES_ITEM.MESSAGE,
        role: t.role,
        content: [{ type: t.role === ROLE.ASSISTANT ? RESPONSES_ITEM.OUTPUT_TEXT : RESPONSES_ITEM.INPUT_TEXT, text: t.content }],
    }));
    const next = input[idx];
    const last = block[block.length - 1];
    if (next && next.role === last.role && Array.isArray(next.content)
        && next.content.length === 1 && typeof next.content[0]?.text === "string") {
        last.content[0].text = `${last.content[0].text}${SEP}${next.content[0].text}`;
        input.splice(idx, 1);
    }
    input.splice(idx, 0, ...block);
}
