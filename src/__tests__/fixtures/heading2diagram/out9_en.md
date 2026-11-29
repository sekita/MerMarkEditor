# Example 9 — Genogram

The genogram markers `&結婚` (married), `&離婚` (divorced), `亡` (deceased), `本人` (self), and `＊` (emphasis) are fixed tokens and are written as is in English documents too.

```mermaid
block
columns 6
N1["亡Grandfather"] M1((" ")) N1s[/"Grandmother"\] space:3
space:6
N1_1["Father"] M1_1((" ")) N1_1s[/"Mother"\] N1_2[/"Aunt"\] M1_2(("//")) N1_2s["　"]
space:6
space N1_1_1[["本人＊"]] N1_1_2[/"Sister"\] space N1_2_1(("　")) space

N1 --- M1
M1 --- N1s
M1 --- N1_1
N1_1 --- M1_1
M1_1 --- N1_1s
M1 --- N1_2
N1_2 --- M1_2
M1_2 --- N1_2s
M1_1 --- N1_1_1
M1_1 --- N1_1_2
M1_2 --- N1_2_1

style N1 fill:#000,color:#fff
style M1 fill:#000
style M1_1 fill:#000
style N1_1_1 fill:#ff0,stroke-width:3px
style M1_2 fill:#fff
```
