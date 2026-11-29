# Example 2 — Shapes, colors, and edge labels

## hier-block (--direction LR --layout tight)

```mermaid
block
columns 4
space N1_1["Finalize agenda"] space:2
space:3 N1_2_1["Previous minutes"]
N1[["Meeting preparation"]] N1_2(["Prepare materials"]) space N1_2_2["Performance data"]
space:3 N1_2_3["Proposal"]
space N1_3{{"Arrange venue"}} space N1_3_1[/"Schedule"/]
space:3 N1_3_2["Check equipment"]

N1 --- N1_1
N1 --- N1_2
N1 --- N1_3
N1_2 --- N1_2_1
N1_2 --- N1_2_2
N1_2 --- N1_2_3
N1_3 -- "Attendees confirmed" ---> N1_3_1
N1_3 -- "Venue confirmed" ---> N1_3_2

style N1_2 fill:#FAF
style N1_3 fill:#0FF
```

## hier-flow (--direction LR)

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
N1[["Meeting preparation"]] --- N1_1["Finalize agenda"]
N1 --- N1_2(["Prepare materials"])
N1 --- N1_3{{"Arrange venue"}}
N1_2 --- N1_2_1["Previous minutes"]
N1_2 --- N1_2_2["Performance data"]
N1_2 --- N1_2_3["Proposal"]
N1_3 --> |"Attendees confirmed"|N1_3_1[/"Schedule"/]
N1_3 --> |"Venue confirmed"|N1_3_2["Check equipment"]

style N1_2 fill:#FAF
style N1_3 fill:#0FF
```

## hier-mindlabel (--direction LR)

```plantuml
@startmindmap
<style>
mindmapDiagram {
  node {
    RoundCorner 0
    Padding 3
    Margin 5
  }
  .N1_2Node {
    BackgroundColor #FAF
  }
  .N1_3Node {
    BackgroundColor #0FF
  }
}
</style>
left to right direction
* Meeting preparation
** Finalize agenda
** Prepare materials <<N1_2Node>>
*** Previous minutes
*** Performance data
*** Proposal
** Arrange venue <<N1_3Node>>
***_ Attendees confirmed
**** Schedule
***_ Venue confirmed
**** Check equipment
@endmindmap
```

## struct-flow (--layout tight)

```mermaid
block
columns 4
N1[["Meeting preparation"]] N1_1["Finalize agenda"] space:2
space N1_2(["Prepare materials"]) space N1_2_1["Previous minutes"]
space:3 N1_2_2["Performance data"]
space:3 N1_2_3["Proposal"]
space N1_3{{"Arrange venue"}} space N1_3_1[/"Schedule"/]
space:3 N1_3_2["Check equipment"]

N1 --- N1_1
N1_1 --- N1_2
N1_2 --- N1_2_1
N1_2_1 --- N1_2_2
N1_2_2 --- N1_2_3
N1_2 --- N1_3
N1_3 -- "Attendees confirmed" ---> N1_3_1
N1_3 -- "Venue confirmed" ---> N1_3_2

style N1_2 fill:#FAF
style N1_3 fill:#0FF
```
