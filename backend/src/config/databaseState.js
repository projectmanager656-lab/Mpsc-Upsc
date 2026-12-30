let databaseState = 'disconnected';

export function getDatabaseState() {
  return databaseState;
}

export function setDatabaseState(nextState) {
  databaseState = nextState;
}
