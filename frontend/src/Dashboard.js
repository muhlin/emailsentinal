import React, {useState, useEffect} from 'react';
import {auth, firestore} from './firebase';

function Dashboard() {
  const [user, setUser] = useState(null);
  const [agentStatus, setAgentStatus] = useState("inactive");

  useEffect(() => {
    const unsubscribe = auth.onAuthStateChanged((user) => {
      if (user) {
        setUser(user);
        const userRef = firestore.collection("users").doc(user.uid);
        userRef.onSnapshot((doc) => {
          if (doc.exists) {
            setAgentStatus(doc.data().agentStatus);
          }
        });
      } else {
        setUser(null);
      }
    });
    return unsubscribe;
  }, []);

  const toggleAgentStatus = () => {
    if (user) {
      const newStatus = agentStatus === "active" ? "inactive" : "active";
      firestore.collection("users").doc(user.uid).update({agentStatus: newStatus});
    }
  };

  const signOut = () => {
    auth.signOut();
  };

  return (
    <div>
      {user && (
        <div>
          <h1>Dashboard</h1>
          <p>Welcome, {user.displayName}</p>
          <p>Email: {user.email}</p>
          <p>Agent Status: {agentStatus}</p>
          <label>
            <input type="checkbox" checked={agentStatus === "active"} onChange={toggleAgentStatus} />
            Enable Agent
          </label>
          <button onClick={signOut}>Log Out</button>
        </div>
      )}
    </div>
  );
}

export default Dashboard;