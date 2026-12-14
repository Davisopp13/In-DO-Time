"use client";
import { useLayoutEffect, useState } from "react";
import { Project, types } from "@/lib/tracker";
import { modelPage } from "@/lib/modelPage";
export function ProjectFields({
  p,
  available,
  initial,
  area,
}: {
  p?: Project;
  available: string[];
  initial: string;
  area: string;
}) {
  const [type, select] = useState(initial),
    [link, set] = useState(p?.link || ""),
    print = type === types[2];
  useLayoutEffect(() => set(p?.link || ""), [p?.link]);
  return (
    <>
      <label>
        Project name
        <input required name="name" defaultValue={p?.name} />
      </label>
      <div className="pair">
        <label>
          Type
          <select
            name="type"
            value={type}
            onChange={(e) => {
              const value = e.target.value;
              const controls = e.target.form!.elements;
              const status = controls.namedItem("status") as HTMLSelectElement;
              if (!p && value === types[2]) {
                status.value = "Waiting";
                const last = controls.namedItem("last") as HTMLInputElement;
                const next = controls.namedItem("next") as HTMLInputElement;
                if (!last.value) last.value = "Added to print queue";
                if (!next.value) next.value = "Review print preparation";
                (controls.namedItem("live") as HTMLInputElement).checked =
                  false;
              } else if (
                value !== types[2] &&
                ["Waiting", "Printing"].includes(status.value)
              ) {
                status.value = "Building";
                const last = controls.namedItem("last") as HTMLInputElement;
                const next = controls.namedItem("next") as HTMLInputElement;
                if (last.value === "Added to print queue") last.value = "";
                if (next.value === "Review print preparation") next.value = "";
              }
              select(value);
            }}
          >
            {available.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Area
          <select name="area" defaultValue={p?.area || area}>
            <option>Personal</option>
            <option>DO Code Lab</option>
          </select>
        </label>
      </div>
      <details className="typeGuide">
        <summary>Which type should I choose?</summary>
        <div>
          <p>Choose by purpose. A PWA can be a website or an app.</p>
          <ul>
            <li><b>Websites</b> are mainly for reading or browsing.</li>
            <li><b>Apps</b> help people do a task, even if they only run locally.</li>
            <li><b>Software &amp; tools</b> covers utilities, scripts and automation.</li>
            <li><b>Games</b> stay games on any platform.</li>
            <li><b>3D printing</b> is for models and print jobs.</li>
            <li><b>Hardware &amp; electronics</b> is for physical devices and circuits.</li>
            <li>Choose <b>Personal / other</b> when none of these fit.</li>
          </ul>
        </div>
      </details>
      <label>
        {print ? "Model page URL" : "Repo or resource URL"}
        <input
          name="link"
          type="url"
          placeholder={
            print ? "https://makerworld.com/en/models/…" : "https://"
          }
          value={link}
          onChange={(e) => set(e.target.value.trim())}
          onBlur={() => {
            if (print && modelPage(link)) set(modelPage(link));
          }}
        />
      </label>
      <small>Use public HTTPS URLs without private parameters.</small>
    </>
  );
}
