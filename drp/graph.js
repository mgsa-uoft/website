"use strict";

const data = DRP_GRAPH_DATA;
const get = (id) => document.getElementById(id);
const graph = get("project-graph");
const plot = get("plot");
const search = get("graph-search");
const list = get("result-list");
const details = get("details");
const detailsTitle = get("details-title");
const clearSelection = get("clear-selection");
const tooltip = get("tooltip");

const subjects = data.subjects.map((subject) => ({ ...subject, kind: "subject", neighbors: [] }));
const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
const projects = data.projects.map((project) => ({
  ...project,
  kind: "project",
  neighbors: [...new Set(project.subjects)].map((id) => subjectById.get(id)).filter(Boolean),
}));
const nodes = [...subjects, ...projects];
const edges = projects.flatMap((project) => project.neighbors.map((subject) => {
  subject.neighbors.push(project);
  return { subject, project };
}));
const byTitle = (a, b) => a.title.localeCompare(b.title);
const sortedSubjects = [...subjects].sort(byTitle);
const sortedProjects = [...projects].sort(byTitle);
let selected = null;
let layoutWidth = 0;
let layoutHeight = 0;
let pan = null;
let view = { x: 0, y: 0, scale: 1 };

get("cohort").textContent = data.cohort;
get("subject-count").textContent = subjects.length;
get("project-count").textContent = projects.length;
get("edge-count").textContent = edges.length;

function svgElement(tag, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    element.setAttribute(name, value);
  }
  return element;
}

const viewport = svgElement("g");
const edgeLayer = svgElement("g", { "aria-hidden": "true" });
const nodeLayer = svgElement("g");
viewport.append(edgeLayer, nodeLayer);
graph.append(viewport);

for (const edge of edges) {
  edge.element = svgElement("line", { class: "graph-edge" });
  edgeLayer.append(edge.element);
}

for (const node of nodes) {
  const isSubject = node.kind === "subject";
  const radius = isSubject ? 9 + Math.sqrt(node.neighbors.length) * 1.7 : 5.5;
  const element = svgElement("g", {
    class: "graph-node",
    "data-kind": node.kind,
    "data-title": node.title,
    "aria-label": node.title + ", " + node.kind,
    "aria-pressed": "false",
    role: "button",
    tabindex: "0",
  });
  element.append(
    svgElement("circle", { class: "hit-area", r: isSubject ? 23 : 15 }),
    svgElement("circle", { class: "ring", r: radius + (isSubject ? 6 : 3.5) }),
    svgElement("circle", { class: "target", r: radius }),
  );
  if (isSubject) {
    node.label = svgElement("text", { class: "label", "aria-hidden": "true" });
    element.append(node.label);
  }
  node.element = element;
  node.radius = radius;
  element.addEventListener("click", () => selectNode(node, "graph"));
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      selectNode(node, "graph");
    }
  });
  element.addEventListener("pointerenter", (event) => {
    if (event.pointerType !== "touch") showTooltip(node);
  });
  element.addEventListener("pointerleave", hideTooltip);
  element.addEventListener("focus", () => showTooltip(node));
  element.addEventListener("blur", hideTooltip);
  nodeLayer.append(element);
}

function wrapLabel(label, limit) {
  const lines = [];
  let line = "";
  for (const word of label.split(/\s+/)) {
    if (line && line.length + word.length + 1 > limit) {
      lines.push(line);
      line = word;
    } else {
      line = line ? line + " " + word : word;
    }
  }
  lines.push(line);
  return lines;
}

function placeNodes() {
  const compact = plot.clientWidth < 510;
  const width = compact ? 580 : 930;
  const height = 600;
  if (width === layoutWidth) return;

  layoutWidth = width;
  layoutHeight = height;
  graph.setAttribute("viewBox", [0, 0, width, height].join(" "));
  graph.classList.toggle("is-compact", compact);
  const center = { x: width / 2, y: height / 2 };
  const radiusX = width * (compact ? 0.334 : 0.36);
  const radiusY = 210;

  subjects.forEach((subject, index) => {
    const angle = 2 * Math.PI * index / subjects.length - Math.PI / 2;
    subject.x = center.x + radiusX * Math.cos(angle);
    subject.y = center.y + radiusY * Math.sin(angle);
    subject.angle = angle;

    const lines = wrapLabel(subject.title, compact ? 15 : 22);
    const above = Math.sin(angle) < 0;
    const firstY = (above ? -1 : 1) * (subject.radius + 19) - (above ? (lines.length - 1) * 18 : 0);
    subject.label.replaceChildren(...lines.map((line, lineIndex) => {
      const span = svgElement("tspan", { x: 0, y: firstY + lineIndex * 18 });
      span.textContent = line;
      return span;
    }));
  });

  // Place each project near the average position of its subject nodes.
  // A little separation and a fixed number of relaxation steps keep the layout repeatable.
  projects.forEach((project, index) => {
    const subjectCount = project.neighbors.length;
    const average = subjectCount
      ? project.neighbors.reduce((sum, subject) => ({
        x: sum.x + subject.x / subjectCount,
        y: sum.y + subject.y / subjectCount,
      }), { x: 0, y: 0 })
      : center;
    const inward = subjectCount === 1 ? 0.74 : 0.9;
    const angle = index * 2.399963;
    project.anchorX = center.x + inward * (average.x - center.x) + 16 * Math.cos(angle);
    project.anchorY = center.y + inward * (average.y - center.y) + 16 * Math.sin(angle);
    project.x = project.anchorX;
    project.y = project.anchorY;
  });

  for (let step = 0; step < 115; step += 1) {
    for (const project of projects) {
      project.x += (project.anchorX - project.x) * 0.07;
      project.y += (project.anchorY - project.y) * 0.07;
    }

    for (let index = 0; index < projects.length; index += 1) {
      const project = projects[index];
      for (let otherIndex = index + 1; otherIndex < projects.length; otherIndex += 1) {
        const other = projects[otherIndex];
        const dx = project.x - other.x;
        const dy = project.y - other.y;
        const distance = Math.hypot(dx, dy) || 0.001;
        const push = Math.max(0, (compact ? 37 : 41) - distance) * 0.24 / distance;
        project.x += dx * push;
        project.y += dy * push;
        other.x -= dx * push;
        other.y -= dy * push;
      }
      for (const subject of subjects) {
        const dx = project.x - subject.x;
        const dy = project.y - subject.y;
        const distance = Math.hypot(dx, dy) || 0.001;
        const push = Math.max(0, subject.radius + 26 - distance) * 0.3 / distance;
        project.x += dx * push;
        project.y += dy * push;
      }
      project.x = Math.max(32, Math.min(width - 32, project.x));
      project.y = Math.max(32, Math.min(height - 32, project.y));
    }
  }

  for (const node of nodes) {
    node.element.setAttribute("transform", "translate(" + node.x + " " + node.y + ")");
  }
  for (const { element, subject, project } of edges) {
    element.setAttribute("x1", subject.x);
    element.setAttribute("y1", subject.y);
    element.setAttribute("x2", project.x);
    element.setAttribute("y2", project.y);
  }

  resetView();
}

function showTooltip(node) {
  tooltip.textContent = node.title;
  tooltip.hidden = false;
  const nodeBounds = node.element.querySelector(".target").getBoundingClientRect();
  const plotBounds = plot.getBoundingClientRect();
  const x = nodeBounds.left + nodeBounds.width / 2 - plotBounds.left;
  const y = nodeBounds.top - plotBounds.top;
  const left = Math.max(8, Math.min(plotBounds.width - tooltip.offsetWidth - 8, x - tooltip.offsetWidth / 2));
  tooltip.style.left = left + "px";
  tooltip.style.top = Math.max(8, y - tooltip.offsetHeight - 9) + "px";
}

function hideTooltip() {
  tooltip.hidden = true;
}

function searchText(value) {
  return value.toLocaleLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function selectNode(node, origin) {
  selected = node;
  search.value = "";
  updateSelection();
  if (origin === "list") {
    detailsTitle.tabIndex = -1;
    detailsTitle.focus();
  } else if (window.matchMedia("(max-width: 760px)").matches) {
    detailsTitle.closest(".explorer").scrollIntoView({ block: "nearest" });
  }
}

function updateSelection() {
  const query = searchText(search.value.trim());
  const matches = query
    ? [...sortedSubjects, ...sortedProjects].filter((node) => searchText(node.title).includes(query))
    : [];
  const focus = new Set(selected ? [selected] : matches);
  const highlight = new Set([...focus, ...[...focus].flatMap((node) => node.neighbors)]);
  const hasFilter = Boolean(query || selected);

  for (const node of nodes) {
    node.element.classList.toggle("is-dimmed", hasFilter && !highlight.has(node));
    node.element.classList.toggle("is-selected", node === selected);
    node.element.setAttribute("aria-pressed", String(node === selected));
  }
  for (const { element, subject, project } of edges) {
    const active = focus.has(subject) || focus.has(project);
    element.classList.toggle("is-active", active);
    element.classList.toggle("is-dimmed", hasFilter && !active);
  }

  details.replaceChildren();
  clearSelection.hidden = !hasFilter;
  detailsTitle.classList.toggle("selected-title", Boolean(selected));
  let items = sortedSubjects;
  let announcement = "";

  if (selected) {
    detailsTitle.textContent = selected.title;
    const topicLink = document.createElement("a");
    topicLink.className = "project-link";
    topicLink.href = "topic.html?" + new URLSearchParams({
      [selected.kind]: selected.id ?? selected.title,
    });
    topicLink.textContent = "Open topic page";
    details.append(topicLink);
    items = [...selected.neighbors].sort(byTitle);
    const description = document.createElement("p");
    if (selected.kind === "subject") {
      description.textContent = items.length
        ? items.length + (items.length === 1 ? " project" : " projects")
        : "No projects are assigned to this subject yet.";
    } else {
      description.textContent = items.length ? "Linked subjects" : "No subjects are assigned to this project yet.";
    }
    details.append(description);
    announcement = selected.title + " selected. " + description.textContent;
  } else if (query) {
    detailsTitle.textContent = "Search results";
    items = matches;
    const description = document.createElement("p");
    description.textContent = items.length
      ? items.length + (items.length === 1 ? " match" : " matches")
      : "No subjects or projects match your search.";
    details.append(description);
    announcement = description.textContent;
  } else {
    detailsTitle.textContent = "Subjects";
  }

  list.replaceChildren(...items.map((node) => {
    const row = document.createElement("li");
    const button = document.createElement("button");
    const dot = document.createElement("span");
    const title = document.createElement("span");
    button.type = "button";
    button.className = "result";
    dot.className = node.kind === "project" ? "dot project" : "dot";
    dot.setAttribute("aria-hidden", "true");
    title.className = "result-name";
    title.textContent = node.title;
    button.append(dot, title);
    if (node.kind === "subject") {
      const count = document.createElement("span");
      count.className = "count";
      count.textContent = node.neighbors.length;
      count.setAttribute("aria-label", node.neighbors.length + " projects");
      button.append(count);
    }
    button.addEventListener("click", () => selectNode(node, "list"));
    row.append(button);
    return row;
  }));
  get("results").scrollTop = 0;
  get("status").textContent = announcement;
}

function clearFilter() {
  selected = null;
  search.value = "";
  updateSelection();
  search.focus();
}

search.addEventListener("input", () => {
  selected = null;
  updateSelection();
});
search.addEventListener("keydown", (event) => {
  if (event.key === "Escape") clearFilter();
});
clearSelection.addEventListener("click", clearFilter);

function displayView() {
  viewport.setAttribute("transform", "translate(" + view.x + " " + view.y + ") scale(" + view.scale + ")");
  hideTooltip();
}

function resetView() {
  view = { x: 0, y: 0, scale: 1 };
  displayView();
}

function zoom(factor, anchorX = layoutWidth / 2, anchorY = layoutHeight / 2) {
  const scale = Math.max(0.65, Math.min(3.6, view.scale * factor));
  const ratio = scale / view.scale;
  view.x = anchorX - (anchorX - view.x) * ratio;
  view.y = anchorY - (anchorY - view.y) * ratio;
  view.scale = scale;
  displayView();
}

function svgPoint(event) {
  const point = graph.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  return point.matrixTransform(graph.getScreenCTM().inverse());
}

get("zoom-in").addEventListener("click", () => zoom(1.25));
get("zoom-out").addEventListener("click", () => zoom(0.8));
get("reset-view").addEventListener("click", resetView);

graph.addEventListener("wheel", (event) => {
  event.preventDefault();
  const point = svgPoint(event);
  zoom(event.deltaY < 0 ? 1.13 : 1 / 1.13, point.x, point.y);
}, { passive: false });

graph.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary || event.target.closest(".graph-node")) return;
  const point = svgPoint(event);
  pan = { id: event.pointerId, startX: point.x - view.x, startY: point.y - view.y };
  graph.setPointerCapture(event.pointerId);
  graph.classList.add("is-panning");
});

graph.addEventListener("pointermove", (event) => {
  if (pan?.id !== event.pointerId) return;
  const point = svgPoint(event);
  view.x = point.x - pan.startX;
  view.y = point.y - pan.startY;
  displayView();
});

graph.addEventListener("lostpointercapture", (event) => {
  if (pan?.id !== event.pointerId) return;
  pan = null;
  graph.classList.remove("is-panning");
});

placeNodes();
updateSelection();
new ResizeObserver(placeNodes).observe(plot);
