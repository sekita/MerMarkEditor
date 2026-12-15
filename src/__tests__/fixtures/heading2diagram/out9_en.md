# Example 9 — Genogram

In `genogram`, the English markers `Client` (self), `Black-filled;`, `borderless;`, `dotted;`, and `(H)` (living together) can be used instead of `本人`, `黒塗り;`, `無枠;`, `点線;`, and `(同)`.

```mermaid
block
columns 9
N1["Grandfather"] M1a01(["---"]) space:4 M1a02(["---"]) N1a(("Grandmother")) space:1
space:9
space:1 N1a01["Father (H)"] M1a01a01(["---"]) M1a01a02(["---"]) M1a01a03(["---"]) N1a01a(("Mother (H)")) N1a02(("Aunt")) M1a02a01(["//"]) N1a02a["　"]
space:9
space:2 N1a01a01(("Sister")) N1a01a02["(H)"] N1a01a03_1["Brother1"] N1a01a03_2["Brother2"] space:1 N1a02a01[/"　"\] space:1

N1 --- M1a01
M1a01 --- M1a02
M1a02 --- N1a

M1a01 --- N1a01
M1a02 --- N1a02

N1a01 --- M1a01a01
M1a01a01 --- M1a01a02
M1a01a02 --- M1a01a03
M1a01a03 --- N1a01a

N1a02 --- M1a02a01
M1a02a01 --- N1a02a

M1a01a01 --- N1a01a01
M1a01a02 --- N1a01a02
M1a01a03 --- N1a01a03_1
M1a01a03 --- N1a01a03_2
N1a01a03_1 --- N1a01a03_2
M1a02a01 --- N1a02a01

style N1 fill:#000,color:#fff
style N1a01 fill:#ffd,stroke-width:3px
style N1a01a fill:#ffd,stroke-width:3px
style N1a01a02 fill:#ffd,stroke-width:8px
```
