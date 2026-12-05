---
title: "Canvas 也要有性能预算"
description: "限制像素比，比一味减少节点更有效。"
pubDate: 2026-11-06
tags: [性能, 前端, Canvas]
mood: 发现
accent: violet
---

移动端的 `devicePixelRatio` 可能是 3。若把 Canvas 也按 3 倍尺寸绘制，即使节点不多，填充率也会明显上升。

一个实用起点是把 DPR 限制在 2，再观察实际清晰度。对于以线条和圆点为主的知识图谱，2 倍已经足够细腻。页面离开视口时取消动画帧，也能避免不可见的电量消耗。
