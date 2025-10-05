import React from 'react';
import {auth} from './firebase';
import firebase from 'firebase/app';

function Login() {
  const signInWithGoogle = () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider);
  };

  return (
    <div>
      <h1>Gmail Sentinel</h1>
      <p>An AI Email Labeling Agent.</p>
      <button onClick={signInWithGoogle}>Connect with Google</button>
    </div>
  );
}

export default Login;