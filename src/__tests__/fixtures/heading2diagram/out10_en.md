# Example 10 — Reverse and bidirectional arrows

## hier-block

```mermaid
block
columns 5
space:2 N1["Meeting preparation"] space:2
space:5
N1_1["Finalize agenda"] N1_2["Prepare materials"] N1_3["Arrange venue"] N1_4["Schedule"] N1_5["Check equipment"]

N1 ---> N1_1
N1 <--- N1_2
N1 <---> N1_3
N1 <-.-> N1_4
N1 <===> N1_5
```

## star

```mermaid
block
columns 3
space N1_1["Finalize agenda"] space
N1_5["Check equipment"] space N1_2["Prepare materials"]
space N1["Meeting preparation"] space
N1_4["Schedule"] space N1_3["Arrange venue"]

N1 ---> N1_1
N1 <--- N1_2
N1 <---> N1_3
N1 <-.-> N1_4
N1 <===> N1_5
```
