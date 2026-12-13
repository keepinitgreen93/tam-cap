import type { OffscreenRequest, RecordingMode } from "./types";

// The recorder normally lives in a Chrome offscreen document. Chromium forks
// such as Perplexity Comet never show the screen picker for an offscreen
// document, so getDisplayMedia() waits forever and Record appears to do
// nothing. Screen and window recordings therefore run in a small extension
// window, which every Chromium browser can attach the picker to. Camera and tab
// recordings, device probing and the camera preview stay in the offscreen
// document.
export const RECORDER_HOST_PATH = "offscreen.html?role=host";
export const RECORDER_HOST_QUERY_ROLE = "host";

export const usesRecorderHost = (mode: RecordingMode) =>
	mode === "fullscreen" || mode === "window";

// Requests that belong to the live recording session and must reach whichever
// document owns it. Everything else (camera preview, device and microphone
// probes) always goes to the offscreen document.
const RECORDER_HOST_REQUEST_TYPES: ReadonlySet<OffscreenRequest["type"]> =
	new Set([
		"start-recording",
		"stop-recording",
		"pause-recording",
		"resume-recording",
		"get-recording-status",
		"acknowledge-error",
		"retry-upload",
		"toggle-microphone-mute",
	]);

export const isRecorderHostRequestType = (type: OffscreenRequest["type"]) =>
	RECORDER_HOST_REQUEST_TYPES.has(type);

export const isRecorderHostLocation = (search: string) =>
	new URLSearchParams(search).get("role") === RECORDER_HOST_QUERY_ROLE;

// A request is handled by the recorder host document only when the service
// worker marked it, and by the offscreen document only when it did not.
export const isForRecorderHost = (message: unknown) =>
	typeof message === "object" &&
	message !== null &&
	"recorder" in message &&
	message.recorder === RECORDER_HOST_QUERY_ROLE;
