# Example 1 — Basic hierarchy

Listing several diagram types after `-t` generates several diagrams from one block.

## hier-block, hier-flow, and hier-mind (default settings)

```mermaid
block
columns 6
space:2 N1["Meeting preparation"] space:3
space:6
N1_1["Finalize agenda"] space N1_2["Prepare materials"] space N1_3["Arrange venue"] space
space:6
space N1_2_1["Previous minutes"] N1_2_2["Performance data"] N1_2_3["Proposal"] N1_3_1["Schedule"] N1_3_2["Check equipment"]

N1 --- N1_1
N1 --- N1_2
N1 --- N1_3
N1_2 --- N1_2_1
N1_2 --- N1_2_2
N1_2 --- N1_2_3
N1_3 --- N1_3_1
N1_3 --- N1_3_2
```

```mermaid
---
config:
  flowchart:
    padding: 8
    nodeSpacing: 30
    rankSpacing: 30
    diagramPadding: 5
---
flowchart TB
N1["Meeting preparation"] --- N1_1["Finalize agenda"]
N1 --- N1_2["Prepare materials"]
N1 --- N1_3["Arrange venue"]
N1_2 --- N1_2_1["Previous minutes"]
N1_2 --- N1_2_2["Performance data"]
N1_2 --- N1_2_3["Proposal"]
N1_3 --- N1_3_1["Schedule"]
N1_3 --- N1_3_2["Check equipment"]
```

```plantuml
@startmindmap
<style>
mindmapDiagram {
  node {
    RoundCorner 0
    Padding 3
    Margin 5
  }
}
</style>
top to bottom direction
* Meeting preparation
** Finalize agenda
** Prepare materials
*** Previous minutes
*** Performance data
*** Proposal
** Arrange venue
*** Schedule
*** Check equipment
@endmindmap
```

## struct-flow (--layout tight)

```mermaid
block
columns 3
N1["Meeting preparation"] N1_1["Finalize agenda"] space
space N1_2["Prepare materials"] N1_2_1["Previous minutes"]
space:2 N1_2_2["Performance data"]
space:2 N1_2_3["Proposal"]
space N1_3["Arrange venue"] N1_3_1["Schedule"]
space:2 N1_3_2["Check equipment"]

N1 --- N1_1
N1_1 --- N1_2
N1_2 --- N1_2_1
N1_2_1 --- N1_2_2
N1_2_2 --- N1_2_3
N1_2 --- N1_3
N1_3 --- N1_3_1
N1_3_1 --- N1_3_2
```
