---
schema: feature/v1
id: landing
kind: feature
title: The landing page shows the real recognition running
short_title: Landing
headline: Pohotovost pro tvou techniku - the story told as a hospital chart, with the synthetic athlete and the real analysers running live on the page.
summary: The landing (index.html, src/landing/) draws the kinematic athlete with p5.js, runs it through the same Coach the app uses, explains push-ups, arm circles and shadowboxing with illustrated interactive guides, and charts the elbow angle and arm-circle angle against exported thresholds; every section links to the code it describes.
status: stable
weight: 10
domain: project
rules: [project.viz-ergonomics, project.everything-interlinked, project.flowbite-gate, project.mobile-first, project.e2e-covers-ui]
docs: [README.md, docs/architecture.md]
adrs: [adr-0001, adr-0005, adr-0007, adr-0008]
related: [camera-recognition, readme-figures]
tags: [landing, p5, echarts, alpine, flowbite]
---

## What it does

It explains BoxER (Box + ER, an emergency room for your technique) section by section, each
step naming the mechanism behind it. Movement guides show the camera angle, a sequence of form
cues and the analyser source; a button switches the live simulator to that movement. The page
also charts measured motion and starts the app in camera, demo or routine mode.
A laboratory runs the athlete at a chosen speed and camera noise through the app's live
biomechanics charts; further sections show the Prismatic family, the algoglyph physics and what
is new in the app. The footer links the app, the docs and the family, and lists the owner's
projects BoxER is built on, from `src/landing/ecosystem.ts`.

## What it does not do

It records nothing: the landing's simulator keeps no journal.
