"use strict";

async function showTopic() {
  const params = new URLSearchParams(location.search);
  const isSubject = params.has("subject");
  const key = params.get(isSubject ? "subject" : "project");
  const group = isSubject ? "subjects" : "projects";
  const node = DRP_GRAPH_DATA[group].find((item) => (item.id ?? item.title) === key);
  const heading = document.getElementById("title");
  const content = document.getElementById("content");

  if (!node) {
    heading.textContent = "Topic not found";
    return;
  }

  document.getElementById("kind").textContent = isSubject ? "Subject" : "Project";
  heading.textContent = node.title;
  document.title = node.title + " · U of T Math DRP";

  if (isSubject) {
    const projects = DRP_GRAPH_DATA.projects
      .filter((project) => project.subjects?.includes(node.id))
      .sort((a, b) => a.title.localeCompare(b.title));
    const list = document.getElementById("project-links");
    list.replaceChildren(...projects.map((project) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.href = "topic.html?" + new URLSearchParams({ project: project.id ?? project.title });
      link.textContent = project.title;
      item.append(link);
      return item;
    }));
    document.getElementById("related-projects").hidden = projects.length === 0;
  }

  function displayText(topics) {
    const entry = topics[group]?.[key];
    if (!entry || typeof entry === "string") {
      content.textContent = entry?.trim() || "This topic has no write-up yet.";
      return;
    }

    content.replaceChildren();
    for (const [field, label] of [
      ["description", "Description"],
      ["mentor", "Mentor"],
      ["email", "Email"],
      ["goalsAndTimeline", "Project goals and timeline"],
      ["prerequisites", "Prerequisites"],
    ]) {
      const heading = document.createElement("h2");
      heading.textContent = label;
      const paragraph = document.createElement("p");
      paragraph.textContent = entry[field]?.trim() || "Not specified.";
      if (field === "email" && entry.email?.trim()) {
        const link = document.createElement("a");
        link.textContent = entry.email.trim();
        link.href = "mailto:" + link.textContent;
        paragraph.replaceChildren(link);
      }
      content.append(heading, paragraph);
    }
  }

  try {
    const response = await fetch("./topics.json", { cache: "no-cache" });
    if (!response.ok) throw new Error("Topic file unavailable");
    displayText(await response.json());
  } catch {
    content.textContent = "The page could not load topics.json from its folder. Choose the file to read this topic.";
    document.getElementById("file-choice").hidden = false;
    document.getElementById("topic-file").addEventListener("change", async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        displayText(JSON.parse(await file.text()));
      } catch {
        content.textContent = "The selected file could not be read. Choose a valid topics.json file.";
      }
    });
  }
}

showTopic();
