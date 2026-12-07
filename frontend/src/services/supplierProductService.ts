import api from './api';

export interface CreateSupplierProductInput {
  barcode: string;
  name: string;
  systemCategoryId: string;
  storeCategoryId: string;
  productionCost: number;
  wholesalePrice: number;
  firstBatchQuantity: number;
  description?: string;
  image?: File | null;
}

export interface ProductCategoryOption {
  id: string;
  name: string;
  productCount?: number;
}

export interface CreateSupplierProductResult {
  productId: string;
  barcode: string;
  name: string;
  categoryName: string;
  description: string | null;
  imageUrl: string | null;
  wholesalePrice: number;
  stockQuantity: number;
  reusedExistingProduct: boolean;
}

interface CreateSupplierProductApiResponse {
  product_id: string;
  barcode: string;
  name: string;
  category_name: string;
  supplier_category_name: string;
  production_cost: number | string;
  description: string | null;
  image_url: string | null;
  wholesale_price: number | string;
  stock_quantity: number;
  reused_existing_product: boolean;
}

export const supplierProductService = {
  async getCategoryOptions(): Promise<{ system: ProductCategoryOption[]; supplier: ProductCategoryOption[] }> {
    const [systemResponse, supplierResponse] = await Promise.all([
      api.get<{ items: Array<{ id: string; name: string }> }>('/categories'),
      api.get<{ items: Array<{ id: string; name: string; product_count: number }> }>('/inventory/categories'),
    ]);
    return {
      system: systemResponse.data.items,
      supplier: supplierResponse.data.items.map((item) => ({ id: item.id, name: item.name, productCount: item.product_count })),
    };
  },

  async create(input: CreateSupplierProductInput): Promise<CreateSupplierProductResult> {
    const formData = new FormData();
    formData.append('barcode', input.barcode.trim());
    formData.append('name', input.name.trim());
    formData.append('system_category_id', input.systemCategoryId);
    formData.append('store_category_id', input.storeCategoryId);
    formData.append('production_cost', String(input.productionCost));
    formData.append('wholesale_price', String(input.wholesalePrice));
    formData.append('first_batch_quantity', String(input.firstBatchQuantity));
    if (input.description?.trim()) formData.append('description', input.description.trim());
    if (input.image) formData.append('image', input.image);

    const { data } = await api.post<CreateSupplierProductApiResponse>(
      '/supplier/products',
      formData,
    );

    return {
      productId: data.product_id,
      barcode: data.barcode,
      name: data.name,
      categoryName: data.category_name,
      description: data.description,
      imageUrl: data.image_url ? new URL(data.image_url, api.defaults.baseURL).toString() : null,
      wholesalePrice: Number(data.wholesale_price),
      stockQuantity: data.stock_quantity,
      reusedExistingProduct: data.reused_existing_product,
    };
  },
};
