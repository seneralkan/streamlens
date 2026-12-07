---
name: kafka-access-debug
description: Explain why a service or principal cannot read from or write to a Kafka topic, using the StreamLens MCP tools for ACLs, topic and broker config. Use for authorization errors, TOPIC_AUTHORIZATION_FAILED, GROUP_AUTHORIZATION_FAILED, or "my service can't consume/produce".
---

# Kafka access debugging

Use the StreamLens MCP tools. They are read-only.

1. Find out the principal the service uses (for example `User:orders-svc`), the topic, the consumer group and the operation. Read these from the service config or the error message.
2. `list_acls`. If its status says the authorizer is disabled or access is denied, report that. Disabled means ACLs are not the cause.
3. A consumer needs both of these:
   - READ on the topic
   - READ on the consumer group

   A producer needs WRITE on the topic. If the producer is idempotent or transactional, it also needs the matching cluster or transactional-id ACLs.
4. Match the principal's bindings against the topic and the group:
   - A binding can be LITERAL or PREFIXED.
   - A DENY binding wins over an ALLOW binding.
   - A host restriction counts too.
5. If the ACLs look correct, call `describe_topic` to check that the topic exists and has leaders. Then call `describe_broker` to check the listener and SASL settings.
6. Report which binding is missing or which DENY is blocking access. Give the exact `kafka-acls` command that would fix it, for a human to run. Never claim that you applied it.
