import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const state = { needRefresh: true, update: vi.fn(() => Promise.resolve()), setNeedRefresh: vi.fn() };
vi.mock("virtual:pwa-register/react", () => ({
  useRegisterSW: () => ({
    needRefresh: [state.needRefresh, state.setNeedRefresh],
    offlineReady: [false, vi.fn()],
    updateServiceWorker: state.update,
  }),
}));

import { UpdateToast } from "../src/offline/UpdateToast";

describe("update toast", () => {
  it('shows "Hay una versión nueva · Actualizar" and applies the update on click', async () => {
    state.needRefresh = true;
    const user = userEvent.setup();
    render(<UpdateToast />);
    expect(screen.getByText(/Hay una versión nueva/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Actualizar" }));
    expect(state.update).toHaveBeenCalledWith(true);
  });

  it("can be postponed", async () => {
    state.needRefresh = true;
    const user = userEvent.setup();
    render(<UpdateToast />);
    await user.click(screen.getByRole("button", { name: "Más tarde" }));
    expect(state.setNeedRefresh).toHaveBeenCalledWith(false);
  });

  it("shows nothing but an empty live region when there is no update", () => {
    state.needRefresh = false;
    const { container } = render(<UpdateToast />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(container.textContent).toBe("");
    expect(container.querySelector('[role="status"]')).toBeEmptyDOMElement(); // present from the start so the message is announced when it appears
  });
});
