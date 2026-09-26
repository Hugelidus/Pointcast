import { describe, expect, it, vi } from "vitest";
import type { RecorderState } from "../recorder-state";
import type { StoredChanges } from "../state-store";

const fake = vi.hoisted(() => ({
  /** Answers the pending get-state request. */
  answer: undefined as ((state: RecorderState) => void) | undefined,
  storageListener: undefined as ((changes: StoredChanges) => void) | undefined,
}));

vi.mock("../messages", () => ({
  sendMessage: () => new Promise<RecorderState>((resolve) => (fake.answer = resolve)),
}));
vi.mock("../state-store", () => ({
  watchStore: (listener: (changes: StoredChanges) => void) => {
    fake.storageListener = listener;
    return () => (fake.storageListener = undefined);
  },
}));

const { followRecording } = await import("./recorder-link");

describe("followRecording", () => {
  it("follows the initial answer and later changes", async () => {
    const onChange = vi.fn();
    followRecording(onChange);
    fake.answer?.({ status: "recording", t0: 1 });
    await vi.waitFor(() => expect(onChange).toHaveBeenCalledWith(true));
    fake.storageListener?.({ state: { status: "idle" } });
    expect(onChange.mock.calls).toEqual([[true], [false]]);
  });

  it("ignores an answer that arrives after unsubscribing (a copy replaced by a newer one)", async () => {
    const onChange = vi.fn();
    const unfollow = followRecording(onChange);
    const answer = fake.answer;
    unfollow();
    answer?.({ status: "recording", t0: 1 });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(onChange).not.toHaveBeenCalled();
    expect(fake.storageListener).toBeUndefined();
  });
});
