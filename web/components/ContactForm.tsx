"use client";

import { useState } from "react";

export function ContactForm() {
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">(
    "idle",
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    message: "",
  });

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setStatus("submitting");
    setErrorMessage(null);

    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error?.message || "Submission failed.");
      }

      setStatus("success");
      setFormData({ name: "", email: "", message: "" });
    } catch (err) {
      setStatus("error");
      setErrorMessage(
        err instanceof Error ? err.message : "Submission failed. Try again.",
      );
    }
  }

  if (status === "success") {
    return (
      <section className="mt-8 p-6 rounded-md bg-[#f4f4f5] border border-[#e4e4e7]">
        <h2 className="text-[15px] font-semibold text-[#111111]">Message sent.</h2>
        <p className="mt-1 text-[13px] leading-6 text-[#52525b]">
          Thanks for reaching out. We’ll get back to you shortly.
        </p>
        <button
          onClick={() => setStatus("idle")}
          className="mt-4 inline-flex items-center gap-2 rounded-md border border-[#e4e4e7] bg-[#ffffff] px-4 py-2 text-[13px] font-medium text-[#111111] transition-colors hover:bg-[#f4f4f5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
        >
          Send another message
        </button>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-8 space-y-4"
      noValidate
    >
      <div className="space-y-2">
        <label
          htmlFor="contact-name"
          className="block text-[13px] font-medium text-[#111111]"
        >
          Name
        </label>
        <input
          id="contact-name"
          name="name"
          value={formData.name}
          onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          placeholder="Your name"
          required
          minLength={2}
          className="w-full rounded-md border border-[#e4e4e7] bg-[#ffffff] px-3 py-2 text-[13px] text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:bg-[#f4f4f5]"
          disabled={status === "submitting"}
        />
      </div>

      <div className="space-y-2">
        <label
          htmlFor="contact-email"
          className="block text-[13px] font-medium text-[#111111]"
        >
          Email
        </label>
        <input
          id="contact-email"
          name="email"
          type="email"
          value={formData.email}
          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          placeholder="you@example.com"
          required
          className="w-full rounded-md border border-[#e4e4e7] bg-[#ffffff] px-3 py-2 text-[13px] text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:bg-[#f4f4f5]"
          disabled={status === "submitting"}
        />
      </div>

      <div className="space-y-2">
        <label
          htmlFor="contact-message"
          className="block text-[13px] font-medium text-[#111111]"
        >
          Message
        </label>
        <textarea
          id="contact-message"
          name="message"
          value={formData.message}
          onChange={(e) => setFormData({ ...formData, message: e.target.value })}
          placeholder="How can we help?"
          required
          minLength={5}
          maxLength={5000}
          rows={4}
          className="w-full rounded-md border border-[#e4e4e7] bg-[#ffffff] px-3 py-2 text-[13px] text-[#111111] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20 disabled:bg-[#f4f4f5]"
          disabled={status === "submitting"}
        />
      </div>

      {errorMessage && (
        <p className="text-[13px] leading-6 text-[#b91c1c]">
          {errorMessage}
        </p>
      )}

      <button
        type="submit"
        disabled={status === "submitting"}
        className="inline-flex items-center gap-2 rounded-md border border-[#e4e4e7] bg-[#111111] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#52525b] disabled:bg-[#f4f4f5] disabled:text-[#52525b] disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111111]/20"
      >
        {status === "submitting" ? "Sending…" : "Send message"}
      </button>
    </form>
  );
}
