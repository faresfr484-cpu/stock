try {
  const status = rs.status();
  print("Replica set already initialized with state: " + status.ok);
} catch (err) {
  print("Initializing replica set rs0...");
  rs.initiate({
    _id: "rs0",
    members: [
      { _id: 0, host: "mongo:27017" }
    ]
  });
  print("Replica set rs0 successfully initialized.");
}

