# Example 8 — Star diagram

## star (default settings)

```heading2diagram -t star
# circle;Meeting preparation:#ffd
## Finalize agenda
## |Previous minutes|solidArrow;Prepare materials
## |Attendees confirmed|solidArrow;fr-rect;Arrange venue:#0FF
## |Venue confirmed|dottedArrow;Schedule
## rounded;Check equipment
```

## star (--degree 30 --line dotted)

```heading2diagram -t star --degree 30 --line dotted
# circle;Meeting preparation:#ffd
## Finalize agenda
## |Previous minutes|solidArrow;Prepare materials
## |Attendees confirmed|solidArrow;fr-rect;Arrange venue:#0FF
## |Venue confirmed|dottedArrow;Schedule
## rounded;Check equipment
```

## star (--layout spacyXY)

```heading2diagram -t star --layout spacyXY
# circle;Meeting preparation:#ffd
## Finalize agenda
## |Previous minutes|solidArrow;Prepare materials
## |Attendees confirmed|solidArrow;fr-rect;Arrange venue:#0FF
## |Venue confirmed|dottedArrow;Schedule
## rounded;Check equipment
```
