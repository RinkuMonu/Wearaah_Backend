import mongoose from 'mongoose';
import SubCategory from '../models/subcategory.modal.js';
import Category from '../models/category.model.js';
await mongoose.connect(process.env.MONGO_URI);
const fallback='https://images.unsplash.com/photo-1542272604-787c3835535d?w=900&q=80&auto=format&fit=crop';
const subRes=await SubCategory.updateMany({ $or:[{smallimage:{ $exists:false }},{smallimage:null},{smallimage:''}] },{ $set:{ smallimage:fallback } });
const catRes=await Category.updateMany({ $or:[{smallimage:{ $exists:false }},{smallimage:null},{smallimage:''}] },{ $set:{ smallimage:fallback } });
console.log({subRes:subRes.modifiedCount,catRes:catRes.modifiedCount});
await mongoose.disconnect();
