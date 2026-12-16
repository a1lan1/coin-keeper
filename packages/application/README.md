# Application layer

Framework-independent use cases coordinating the domain model and persistence port. The UI/store should call these use cases rather than implement financial write rules itself. Local storage adapters are responsible for committing each aggregate and its outbox event in one local database transaction.
