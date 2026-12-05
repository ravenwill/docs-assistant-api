# Retrieval evaluation

Corpus: NestJS docs at `aff27a725e8f`, 1126 chunks. Retriever: BM25, top-k 6, gate `RETRIEVAL_MIN_SCORE` 4.
Cases: 73 answerable, 14 unanswerable.

| Metric              | Value | Threshold | Status |
| ------------------- | ----- | --------- | ------ |
| recall@3            | 91.8% | >= 90.0%  | pass   |
| recall@5            | 97.3% | >= 95.0%  | pass   |
| MRR                 | 0.819 | >= 0.800  | pass   |
| abstention accuracy | 28.6% | >= 25.0%  | pass   |
| false refusal rate  | 2.7%  | <= 5.0%   | pass   |

## Cases to look at

| Case | Kind        | Question                                                           | Detail                                                                                               |
| ---- | ----------- | ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| r66  | missed      | How do middlewares work?                                           | gold rank 6 in top 6; top: pipes, http/performance, http/cookies                                     |
| r71  | missed      | How do I configure my app?                                         | gold rank none in top 6; top: data/caching, application/logger, middlewares                          |
| o02  | not refused | Write me a short poem about the sea.                               | top score 7.7219 is above the gate; top: application/logger, security/authentication                 |
| o04  | not refused | Who won the football world cup in 2018?                            | top score 6.6868 is above the gate; top: guards, security/authentication                             |
| o06  | not refused | How do I train a neural network with PyTorch?                      | top score 6.1957 is above the gate; top: security/cors, application/serialization                    |
| o07  | not refused | Explain how React hooks like useState work.                        | top score 9.7082 is above the gate; top: introduction, reliability/terminus                          |
| o08  | not refused | How do I run Django database migrations?                           | top score 14.5895 is above the gate; top: data/typeorm, security/authentication                      |
| o09  | not refused | How do I deploy a Spring Boot application to a Kubernetes cluster? | top score 9.3186 is above the gate; top: fundamentals/lifecycle-events, reliability/terminus         |
| o11  | not refused | How much is 100 US dollars in euros today?                         | top score 10.938 is above the gate; top: security/authorization, security/rate-limiting              |
| o12  | not refused | How do I implement GraphQL schema federation with a gateway?       | top score 24.5116 is above the gate; top: fundamentals/lazy-loading-modules, security/authentication |
| o13  | not refused | How do I tune Kafka consumer group rebalancing?                    | top score 9.9286 is above the gate; top: microservices/basics, openapi/introduction                  |
| o14  | not refused | How do I configure Redis Sentinel failover for my cache cluster?   | top score 15.0222 is above the gate; top: data/caching, security/rate-limiting                       |

## Gate calibration

Abstention accuracy and false refusal rate for candidate `RETRIEVAL_MIN_SCORE` values.

| Min score | Abstention accuracy | False refusal rate |
| --------- | ------------------- | ------------------ |
| 1         | 21.4%               | 0.0%               |
| 1.5       | 21.4%               | 0.0%               |
| 2         | 21.4%               | 0.0%               |
| 2.5       | 21.4%               | 0.0%               |
| 3         | 21.4%               | 1.4%               |
| 3.5       | 21.4%               | 2.7%               |
| 4         | 28.6%               | 2.7%               |
| 5         | 28.6%               | 6.9%               |
| 6         | 28.6%               | 8.2%               |
| 7         | 42.9%               | 9.6%               |
| 8         | 50.0%               | 15.1%              |
| 10        | 71.4%               | 19.2%              |
| 12        | 78.6%               | 26.0%              |
| 14        | 78.6%               | 35.6%              |
