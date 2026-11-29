# Example 3 — Fishbone and reversed hierarchy

## fishBone

```mermaid
ishikawa-beta
  Easy diagram creation
    Easy setup
      Standard specification
      Low cost
    Easy operation
      Intuitive
      Clear structure
      Automatic
```

## hier-flow (--direction RL --line thickArrow --arrowDirection reverse)

```mermaid
---
config:
  flowchart:
    padding: 8
    nodeSpacing: 30
    rankSpacing: 30
    diagramPadding: 5
---
flowchart LR
N1_1["Easy setup"] ==> N1["Easy diagram creation"]
N1_2["Easy operation"] ==> N1
N1_1_1["Standard specification"] ==> N1_1
N1_1_2["Low cost"] ==> N1_1
N1_2_1["Intuitive"] ==> N1_2
N1_2_2["Clear structure"] ==> N1_2
N1_2_3["Automatic"] ==> N1_2
```
