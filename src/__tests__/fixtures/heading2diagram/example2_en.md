# Example 2 — Shapes, colors, and edge labels

## hier-block (--direction LR --layout tight)

```heading2diagram -t hier-block --direction LR --layout tight
# fr-rect;Meeting preparation
## Finalize agenda
## stadium;Prepare materials:#FAF
### Previous minutes
### Performance data
### Proposal
## hex;Arrange venue:#0FF
### |Attendees confirmed|solidArrow;lean-r;Schedule
### |Venue confirmed|solidArrow;Check equipment
```

## hier-flow (--direction LR)

```heading2diagram -t hier-flow --direction LR
# fr-rect;Meeting preparation
## Finalize agenda
## stadium;Prepare materials:#FAF
### Previous minutes
### Performance data
### Proposal
## hex;Arrange venue:#0FF
### |Attendees confirmed|solidArrow;lean-r;Schedule
### |Venue confirmed|solidArrow;Check equipment
```

## hier-mindlabel (--direction LR)

```heading2diagram -t hier-mindlabel --direction LR
# fr-rect;Meeting preparation
## Finalize agenda
## stadium;Prepare materials:#FAF
### Previous minutes
### Performance data
### Proposal
## hex;Arrange venue:#0FF
### |Attendees confirmed|solidArrow;lean-r;Schedule
### |Venue confirmed|solidArrow;Check equipment
```

## struct-flow (--layout tight)

```heading2diagram -t struct-flow --layout tight
# fr-rect;Meeting preparation
## Finalize agenda
## stadium;Prepare materials:#FAF
### Previous minutes
### Performance data
### Proposal
## hex;Arrange venue:#0FF
### |Attendees confirmed|solidArrow;lean-r;Schedule
### |Venue confirmed|solidArrow;Check equipment
```
