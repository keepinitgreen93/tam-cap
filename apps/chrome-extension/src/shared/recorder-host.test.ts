import { describe, expect, it } from "vitest";
import {
	isForRecorderHost,
	isRecorderHostLocation,
	isRecorderHostRequestType,
	usesRecorderHost,
} from "./recorder-host";

describe("recorder host", () => {
	it("hosts screen and window recordings only", () => {
		expect(usesRecorderHost("fullscreen")).toBe(true);
		expect(usesRecorderHost("window")).toBe(true);
		expect(usesRecorderHost("tab")).toBe(false);
		expect(usesRecorderHost("camera")).toBe(false);
	});

	it("routes session requests but not device or preview requests", () => {
		for (const type of [
			"start-recording",
			"stop-recording",
			"pause-recording",
			"resume-recording",
			"get-recording-status",
			"acknowledge-error",
			"retry-upload",
			"toggle-microphone-mute",
		] as const) {
			expect(isRecorderHostRequestType(type)).toBe(true);
		}
		for (const type of [
			"connect-camera-preview",
			"disconnect-camera-preview",
			"disconnect-camera-previews",
			"enumerate-devices",
			"probe-microphone",
		] as const) {
			expect(isRecorderHostRequestType(type)).toBe(false);
		}
	});

	it("recognises the host document and its requests", () => {
		expect(isRecorderHostLocation("?role=host")).toBe(true);
		expect(isRecorderHostLocation("")).toBe(false);
		expect(isRecorderHostLocation("?role=other")).toBe(false);
		expect(isForRecorderHost({ recorder: "host", type: "x" })).toBe(true);
		expect(isForRecorderHost({ type: "x" })).toBe(false);
		expect(isForRecorderHost(null)).toBe(false);
	});
});
