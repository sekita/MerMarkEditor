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
columns 14
space:5 N1_1["Finalize agenda"]:4 space:5
space:14
space:14
space:14
N1_5["Check equipment"]:4 space:6 N1_2["Prepare materials"]:4
space:14
space:5 N1["Meeting preparation"]:4 space:5
space:14
space:14
space:14
space:14
space:2 N1_4["Schedule"]:4 space:2 N1_3["Arrange venue"]:4 space:2

N1 ---> N1_1
N1 <--- N1_2
N1 <---> N1_3
N1 <-.-> N1_4
N1 <===> N1_5
```
