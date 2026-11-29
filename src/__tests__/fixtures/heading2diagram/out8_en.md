# Example 8 — Star diagram

## star (default settings)

```mermaid
block
columns 22
space:9 N1_1["Finalize agenda"]:4 space:9
space:22
N1_5("Check equipment"):4 space:14 N1_2["Prepare materials"]:4
space:9 N1(("Meeting preparation")):4 space:9
space:22
space:4 N1_4["Schedule"]:4 space:6 N1_3[["Arrange venue"]]:4 space:4

N1 --- N1_1
N1 -- "Previous minutes" ---> N1_2
N1 -- "Attendees confirmed" ---> N1_3
N1 -- "Venue confirmed" -.-> N1_4
N1 --- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```

## star (--degree 30 --line dotted)

```mermaid
block
columns 25
space:15 N1_1["Finalize agenda"]:4 space:6
space:3 N1_5("Check equipment"):4 space:18
space:25
space:10 N1(("Meeting preparation")):4 space:11
N1_4["Schedule"]:4 space:17 N1_2["Prepare materials"]:4
space:25
space:11 N1_3[["Arrange venue"]]:4 space:10

N1 -.- N1_1
N1 -- "Previous minutes" ---> N1_2
N1 -- "Attendees confirmed" ---> N1_3
N1 -- "Venue confirmed" -.-> N1_4
N1 -.- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```

## star (--layout tight)

```mermaid
block
columns 3
space N1_1["Finalize agenda"] space
N1_5("Check equipment") space N1_2["Prepare materials"]
space:3
space N1(("Meeting preparation")) space
space:3
N1_4["Schedule"] space N1_3[["Arrange venue"]]

N1 --- N1_1
N1 -- "Previous minutes" ---> N1_2
N1 -- "Attendees confirmed" ---> N1_3
N1 -- "Venue confirmed" -.-> N1_4
N1 --- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```
