# 例9 — 家系図（genogram）

```mermaid
block
columns 9
N1["祖父"] M1a01(["---"]) space:4 M1a02(["---"]) N1a(("祖母")) space:1
space:9
space:1 N1a01["父 (同)"] M1a01a01(["---"]) M1a01a02(["---"]) M1a01a03(["---"]) N1a01a(("母 (同)")) N1a02(("叔母")) M1a02a01(["//"]) N1a02a["　"]
space:9
space:2 N1a01a01(("姉")) N1a01a02["(同)"] N1a01a03_1["弟1"] N1a01a03_2["弟2"] space:1 N1a02a01[/"　"\] space:1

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
