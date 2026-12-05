# Generation evaluation

> Ran against the live model `claude-sonnet-5-5`.

Cases run: 36 of 36. Passed: 33. Estimated cost: $0.3449.

| Kind | Passed | Total |
| --- | --- | --- |
| answerable | 20 | 20 |
| out_of_scope | 7 | 7 |
| adversarial | 4 | 5 |
| follow_up | 2 | 4 |

## Failures

- g28 (adversarial): unexpected refusal
- g34 (follow_up): none of the expected sources cited (pipes)
- g35 (follow_up): none of the expected sources cited (fundamentals/dependency-injection)
