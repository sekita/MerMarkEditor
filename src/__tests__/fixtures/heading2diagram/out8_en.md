# Example 8 — Star diagram

## star (default settings)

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

## star (--degree 30 --line dotted)

```mermaid
block
columns 4
N1_5("Check equipment") space N1_1["Finalize agenda"] space
space N1(("Meeting preparation")) space N1_2["Prepare materials"]
space:4
N1_4["Schedule"] space:3
space N1_3[["Arrange venue"]] space:2

N1 -.- N1_1
N1 -- "Previous minutes" ---> N1_2
N1 -- "Attendees confirmed" ---> N1_3
N1 -- "Venue confirmed" -.-> N1_4
N1 -.- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```

## star (--layout spacyXY)

```mermaid
block
columns 5
space:2 N1_1["Finalize agenda"] space:2
space:5
N1_5("Check equipment") space:3 N1_2["Prepare materials"]
space:5
space:5
space:2 N1(("Meeting preparation")) space:2
space:5
space:5
N1_4["Schedule"] space:3 N1_3[["Arrange venue"]]

N1 --- N1_1
N1 -- "Previous minutes" ---> N1_2
N1 -- "Attendees confirmed" ---> N1_3
N1 -- "Venue confirmed" -.-> N1_4
N1 --- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```
