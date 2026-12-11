import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useUiFlags } from "@/lib/ui-flags";

// With AG-UI on, only tokens the backend accepts may use POST /api/chat/.
// Everyone else keeps the GET stream (apiService.sendUserQuery).

let bearer: string | null = null;
const sendUserQuery = vi.fn(async () => ({ response: "", status: "success" }));

vi.mock("@/lib/telemetry", () => ({
	markServerRequestStart: vi.fn(),
	startTelemetry: vi.fn(async () => {}),
	logQuestionEvent: vi.fn(),
	endTelemetry: vi.fn(),
	logErrorEvent: vi.fn(),
	logFeedbackEvent: vi.fn()
}));
vi.mock("@/lib/api-service", () => ({
	default: {
		getBearerToken: () => bearer,
		setSessionId: vi.fn(),
		getSuggestions: vi.fn(async () => []),
		handleUnauthorized: vi.fn(),
		sendUserQuery,
		setLocationData: vi.fn(),
		transcribeAudio: vi.fn(),
		blobToBase64: vi.fn()
	}
}));

// Unsigned test tokens: only the claims matter, the signature is never checked here.
const token = (claims: Record<string, unknown>) => {
	const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
	return `${part({ alg: "none", typ: "JWT" })}.${part(claims)}.sig`;
};

type Store = typeof import(".").useChatStore;
let store: Store;
const post = vi.fn();

beforeAll(async () => {
	// The store reaches for browser globals at import time; the suite runs in node.
	Object.defineProperty(globalThis, "window", { configurable: true, value: globalThis });
	const cells = new Map<string, string>();
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: {
			getItem: (key: string) => cells.get(key) ?? null,
			setItem: (key: string, value: string) => void cells.set(key, String(value)),
			removeItem: (key: string) => void cells.delete(key),
			clear: () => cells.clear(),
			key: (index: number) => [...cells.keys()][index] ?? null,
			get length() {
				return cells.size;
			}
		}
	});
	({ useChatStore: store } = await import("."));
});

beforeEach(() => {
	vi.unstubAllGlobals();
	sendUserQuery.mockClear();
	post.mockReset().mockResolvedValue(new Response("", { status: 500 }));
	vi.stubGlobal("fetch", post);
	useUiFlags.setState({ chatAgui: true });
	store.setState({ messages: [], sessionId: "s1", persona: "farmer", isAssistantTyping: false, toast: null, suggestions: [] });
});

describe("which chat endpoint a turn uses when AG-UI is on", () => {
	it("a token with mobile but no phone stays on the GET stream", async () => {
		bearer = token({ sub: "9000000001", mobile: "9000000001", user_type: "farmer" });
		await store.getState().sendText("show my milk", "en");
		expect(sendUserQuery).toHaveBeenCalledTimes(1);
		expect(post).not.toHaveBeenCalled();
	});

	it("a farmer token with phone uses POST /api/chat/", async () => {
		bearer = token({ sub: "9000000001", phone: "9000000001", user_type: "farmer" });
		await store.getState().sendText("show my milk", "en");
		expect(sendUserQuery).not.toHaveBeenCalled();
		expect(post).toHaveBeenCalledTimes(1);
		expect(post.mock.calls[0]?.[1]).toMatchObject({ method: "POST" });
	});
});
