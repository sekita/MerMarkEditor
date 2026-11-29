# Example 1 — Basic hierarchy

Listing several diagram types after `-t` generates several diagrams from one block.

## hier-block, hier-flow, and hier-mind (default settings)

```heading2diagram -t hier-block hier-flow hier-mind
# Meeting preparation
## Finalize agenda
## Prepare materials
### Previous minutes
### Performance data
### Proposal
## Arrange venue
### Schedule
### Check equipment
```

## struct-flow (--layout tight)

```heading2diagram -t struct-flow --layout tight
# Meeting preparation
## Finalize agenda
## Prepare materials
### Previous minutes
### Performance data
### Proposal
## Arrange venue
### Schedule
### Check equipment
```
