import mongoose from 'mongoose'

export async function connectDatabase(mongodbUri) {
  if (!mongodbUri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB Atlas.')
  }
  mongoose.set('strictQuery', true)
  await mongoose.connect(mongodbUri, {
    serverSelectionTimeoutMS: 5000
  })
  return mongoose.connection
}

export function isDatabaseConnected() {
  return mongoose.connection.readyState === 1
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
  }
}
